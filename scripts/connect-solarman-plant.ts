/**
 * Conecta uma usina Solarman a um cliente existente: cria/reaproveita a Usina (plant) e o
 * inversor (provider=solarman), importa o histórico (ano/mês/dia) e roda o 1º sync.
 *
 *   npx tsx scripts/connect-solarman-plant.ts --client "Sâmia" --station 3113634 [--dry-run] [--daily-months 12]
 *
 * Idempotente: rodar de novo só atualiza. Credenciais vêm de SOLARMAN_ACCOUNT/PASSWORD/ORG_ID.
 */
import 'dotenv/config'
import prisma from '../src/lib/prisma'
import { InverterApiFactory } from '../src/backend/generation/repositories/inverter-api.factory'
import { SolarmanInverterApiRepository } from '../src/backend/generation/repositories/implementations/solarman.inverter-api.repository'
import { InverterModel } from '../src/backend/generation/models/inverter.model'
import { PrismaInverterRepository } from '../src/backend/generation/repositories/implementations/prisma.inverter.repository'
import { PrismaGenerationUnitRepository } from '../src/backend/generation/repositories/implementations/prisma.generation-unit.repository'
import { SyncInverterGenerationDataUseCase } from '../src/backend/generation/use-cases/sync-inverter-generation-data.use-case'
import { backfillSolarmanHistory } from '../src/backend/generation/solarman-backfill.service'

function arg(name: string): string | undefined {
    const i = process.argv.indexOf(`--${name}`)
    return i >= 0 ? process.argv[i + 1] : undefined
}

type PlantRow = { id: string, name: string | null, provider: string | null, providerPlantId: string | null, inverters: unknown[] }

const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

async function main() {
    const clientQuery = arg('client')
    const stationId = arg('station')
    const dryRun = process.argv.includes('--dry-run')
    const dailyMonths = Number(arg('daily-months') ?? 12)
    if (!clientQuery || !stationId) throw new Error('Uso: --client "<nome>" --station <id da usina Solarman>')

    // 1. Cliente (busca sem acento, precisa ser único)
    const clients = (await prisma.client.findMany({ where: { deletedAt: null }, select: { id: true, name: true } }))
        .filter((c: { id: string, name: string | null }) => normalize(c.name ?? '').includes(normalize(clientQuery)))
    if (clients.length !== 1) {
        throw new Error(`Cliente "${clientQuery}": ${clients.length} encontrados ${JSON.stringify(clients.map((c: { name: string | null }) => c.name))}`)
    }
    const client = clients[0]
    console.log(`Cliente: ${client.name} (${client.id})`)

    // 2. Usina na Solarman
    const probe = new InverterModel('probe', 'probe', 'solarman', stationId)
    const api = InverterApiFactory.create(probe) as SolarmanInverterApiRepository
    const station = await api.getStationInfo()
    console.log(`Solarman: ${station.name} | ${station.installedCapacity} kWp | ${station.networkStatus} | última leitura ${station.lastUpdateTime ? new Date(station.lastUpdateTime * 1000).toISOString() : '—'} | total ${station.generationTotal} kWh`)

    const existingPlants = await prisma.plant.findMany({ where: { clientId: client.id, deletedAt: null }, include: { inverters: { where: { deletedAt: null } } } })
    console.log(`Usinas atuais do cliente: ${existingPlants.map((p: PlantRow) => `${p.name} [${p.provider ?? '-'}:${p.providerPlantId ?? '-'}] inv=${p.inverters.length}`).join('; ') || 'nenhuma'}`)
    if (dryRun) { console.log('--dry-run: nada gravado.'); return }

    // 3. Plant: mesma providerPlantId > única usina sem integração > nova
    const plantData = {
        provider: 'solarman',
        providerPlantId: String(station.id),
        providerStatus: station.networkStatus ?? undefined,
        installedPowerKw: station.installedCapacity ?? undefined,
        totalEnergyKwh: station.generationTotal ?? undefined,
        address: station.locationAddress ?? undefined,
        latitude: station.locationLat ?? undefined,
        longitude: station.locationLng ?? undefined,
        timezone: 'America/Fortaleza',
        providerMetadata: { source: 'solarman', stationName: station.name, system: station.system, startOperatingTime: station.startOperatingTime },
    }
    let plant = existingPlants.find((p: PlantRow) => p.providerPlantId === String(station.id))
        ?? (existingPlants.filter((p: PlantRow) => !p.provider && p.inverters.length === 0).length === 1 ? existingPlants.find((p: PlantRow) => !p.provider && p.inverters.length === 0) : undefined)
    if (plant) {
        await prisma.plant.update({ where: { id: plant.id }, data: plantData })
        console.log(`Usina atualizada: ${plant.name} (${plant.id})`)
    } else {
        plant = await prisma.plant.create({
            data: { ...plantData, clientId: client.id, name: (station.name ?? 'Usina Solarman').trim(), validationStatus: 'confirmed' },
            include: { inverters: true },
        })
        console.log(`Usina criada: ${plant.name} (${plant.id})`)
    }

    // 4. Inversor
    const inverterRepository = new PrismaInverterRepository(prisma)
    let inverterRow = await prisma.inverter.findFirst({ where: { provider: 'solarman', providerId: String(station.id), clientId: client.id, deletedAt: null } })
    if (!inverterRow) {
        inverterRow = await prisma.inverter.create({
            data: {
                clientId: client.id,
                plantId: plant.id,
                name: (station.name ?? 'Inversor Solarman').trim(),
                provider: 'solarman',
                providerId: String(station.id),
                providerPlantId: String(station.id),
                providerPlantName: station.name ?? undefined,
                providerStatus: station.networkStatus ?? undefined,
                nominalPowerKw: station.installedCapacity ?? undefined,
                timezone: 'America/Fortaleza',
                syncEnabled: true,
                syncIntervalMinutes: 30,
                commissionedAt: station.startOperatingTime ? new Date(station.startOperatingTime * 1000) : undefined,
            },
        })
        console.log(`Inversor criado: ${inverterRow.id}`)
    } else {
        console.log(`Inversor já existe: ${inverterRow.id}`)
    }
    const inverter = await inverterRepository.findById(inverterRow.id)
    if (!inverter) throw new Error('Inversor não encontrado após criar')

    // 5. Histórico + 1º sync
    const backfill = await backfillSolarmanHistory(inverter, { dailyMonths })
    console.log(`Histórico: ${backfill.years} anos, ${backfill.months} meses, ${backfill.days} dias (${backfill.created} criados, ${backfill.updated} atualizados, ${backfill.apiCalls} chamadas)`)

    const sync = await new SyncInverterGenerationDataUseCase(inverterRepository, new PrismaGenerationUnitRepository(prisma)).execute({ inverterId: inverter.id })
    const now = new Date()
    await prisma.inverter.update({ where: { id: inverter.id }, data: { lastSyncAt: now, lastSuccessfulSyncAt: now, lastSyncStatus: 'success', lastSyncError: null } })
    console.log(`Sync: ${sync.message}`)

    const units = await prisma.generationUnit.groupBy({ by: ['generationUnitType'], where: { inverterId: inverter.id }, _count: true, _sum: { energy: true } })
    console.log('Unidades no banco:', units.map((u: { generationUnitType: string, _count: number, _sum: { energy: unknown } }) => `${u.generationUnitType}=${u._count} (${Number(u._sum.energy ?? 0).toFixed(1)} kWh)`).join(', '))
}

main()
    .catch(error => { console.error(error); process.exitCode = 1 })
    .finally(() => prisma.$disconnect())
