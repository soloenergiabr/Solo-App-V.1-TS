import { randomBytes } from 'node:crypto'
import * as bcrypt from 'bcryptjs'
import prisma from '@/lib/prisma'
import { enqueueBackfill } from '@/backend/generation/backfill-queue'
import { FaturapiAdminService } from '@/backend/integrations/faturapi/faturapi-admin.service'
import { FaturapiClient } from '@/backend/integrations/faturapi/faturapi.client'
import { ImportResult, ProImportPayload, ProImportPayloadSchema } from './import-client.schema'

/** Senha inicial dos clientes migrados (decisão do usuário: mesma senha padrão para todos). */
const DEFAULT_CLIENT_PASSWORD = 'solo@2026'

export class ImportConflictError extends Error {
    constructor(message: string, public details: Record<string, string>) {
        super(message)
        this.name = 'ImportConflictError'
    }
}

/**
 * Cria ou atualiza no Solo App um cliente vindo do Solo Pro: Client, User, Plant, Inverter(s) e
 * UC geradora, numa transação. Idempotente: reenviar o mesmo payload não duplica nada.
 * Não notifica o cliente (a migração é silenciosa até o plano de adesão).
 * Depois do commit: conexão Faturapi com o login Enel (opcional) e fila de backfill.
 */
export async function importClientFromPro(input: unknown): Promise<ImportResult> {
    const p = ProImportPayloadSchema.parse(input)

    const saved = await prisma.$transaction(async (tx) => {
        const { client, created } = await upsertClient(tx, p)
        await ensureUser(tx, p, client.id)
        const plant = await upsertPlant(tx, p, client.id)
        const inverters = []
        for (const inv of p.inverters) inverters.push(await upsertInverter(tx, p, inv, client.id, plant.id))
        const unit = p.consumerUnit ? await upsertConsumerUnit(tx, p.consumerUnit, client.id, plant.id) : null
        return { clientId: client.id, clientCreated: created, plantId: plant.id, inverters, consumerUnitId: unit?.id ?? null }
    })

    const faturapi = await connectFaturapi(p, saved.clientId)

    const activatedAt = p.plant.activatedAt ? new Date(p.plant.activatedAt) : undefined
    const backfill: ImportResult['backfill'] = {}
    for (const inv of saved.inverters) backfill[inv.id] = enqueueBackfill({ id: inv.id, provider: inv.provider, from: activatedAt })

    return {
        clientId: saved.clientId,
        clientCreated: saved.clientCreated,
        plantId: saved.plantId,
        inverterIds: saved.inverters.map(i => i.id),
        consumerUnitId: saved.consumerUnitId,
        ...faturapi,
        backfill,
    }
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0]

async function upsertClient(tx: Tx, p: ProImportPayload) {
    const { cpfCnpj, email, soloappId } = p.client
    const byCpf = await tx.client.findFirst({ where: { cpfCnpj, deletedAt: null } })
    const bySoloapp = soloappId ? await tx.client.findFirst({ where: { id: soloappId, deletedAt: null } }) : null
    const byEmail = await tx.client.findFirst({ where: { email, deletedAt: null } })

    if (byCpf && byEmail && byCpf.id !== byEmail.id) {
        throw new ImportConflictError('CPF/CNPJ e e-mail pertencem a clientes diferentes no Solo App', { byCpf: byCpf.id, byEmail: byEmail.id })
    }
    if (byCpf && bySoloapp && byCpf.id !== bySoloapp.id) {
        throw new ImportConflictError('CPF/CNPJ pertence a outro cliente que não o soloappId informado', { byCpf: byCpf.id, bySoloappId: bySoloapp.id })
    }

    const data = {
        name: p.client.name,
        cpfCnpj,
        email,
        ...(p.client.phone ? { phone: p.client.phone } : {}),
        ...(p.client.address ? { address: p.client.address } : {}),
    }
    const existing = byCpf ?? bySoloapp ?? byEmail
    if (existing) {
        if (byEmail && byEmail.id !== existing.id) {
            throw new ImportConflictError('E-mail pertence a outro cliente no Solo App', { client: existing.id, byEmail: byEmail.id })
        }
        return { client: await tx.client.update({ where: { id: existing.id }, data }), created: false }
    }
    const client = await tx.client.create({
        data: { ...data, status: 'client', indicationCode: randomBytes(6).toString('hex') },
    })
    return { client, created: true }
}

async function ensureUser(tx: Tx, p: ProImportPayload, clientId: string) {
    const user = await tx.user.findFirst({ where: { email: p.client.email } })
    if (!user) {
        await tx.user.create({
            data: { email: p.client.email, name: p.client.name, password: await bcrypt.hash(DEFAULT_CLIENT_PASSWORD, 10), clientId },
        })
    } else if (!user.clientId) {
        await tx.user.update({ where: { id: user.id }, data: { clientId } })
    }
}

async function upsertPlant(tx: Tx, p: ProImportPayload, clientId: string) {
    const first = p.inverters[0]
    const providerPlantId = first.providerPlantId ?? first.providerId
    const data = {
        name: p.plant.name,
        provider: first.provider,
        providerPlantId,
        installedPowerKw: p.plant.installedPowerKw,
        address: p.plant.address,
        city: p.plant.city,
        state: p.plant.state,
        validationStatus: 'approved',
    }
    const existing = await tx.plant.findFirst({ where: { clientId, provider: first.provider, providerPlantId, deletedAt: null } })
    if (existing) return tx.plant.update({ where: { id: existing.id }, data })
    return tx.plant.create({ data: { ...data, clientId } })
}

async function upsertInverter(tx: Tx, p: ProImportPayload, inv: ProImportPayload['inverters'][number], clientId: string, plantId: string) {
    const existing = await tx.inverter.findFirst({ where: { provider: inv.provider, providerId: inv.providerId, deletedAt: null } })
    if (existing && existing.clientId !== clientId) {
        throw new ImportConflictError('Inversor já vinculado a outro cliente no Solo App', {
            inverter: existing.id, client: existing.clientId, provider: inv.provider, providerId: inv.providerId,
        })
    }
    const installedAt = p.plant.activatedAt ? new Date(p.plant.activatedAt) : undefined
    const data = {
        plantId,
        providerPlantId: inv.providerPlantId,
        providerPlantName: inv.providerPlantName,
        serialNumber: inv.serialNumber,
        manufacturer: inv.manufacturer,
        nominalPowerKw: inv.nominalPowerKw,
        ...(installedAt ? { installedAt } : {}),
    }
    if (existing) return tx.inverter.update({ where: { id: existing.id }, data })
    return tx.inverter.create({
        data: {
            ...data,
            name: inv.providerPlantName ?? p.plant.name,
            provider: inv.provider,
            providerId: inv.providerId,
            clientId,
            syncEnabled: true,
        },
    })
}

async function upsertConsumerUnit(tx: Tx, uc: NonNullable<ProImportPayload['consumerUnit']>, clientId: string, plantId: string) {
    const data = {
        plantId,
        installationNumber: uc.installationNumber,
        clientNumber: uc.clientNumber,
        accountHolder: uc.accountHolder,
        distributor: uc.distributor,
        isGenerator: true,
        isConsumer: true,
    }
    const existing = await tx.consumerUnit.findFirst({ where: { clientId, installationNumber: uc.installationNumber, deletedAt: null } })
    if (existing) return tx.consumerUnit.update({ where: { id: existing.id }, data })
    return tx.consumerUnit.create({ data: { ...data, clientId } })
}

async function connectFaturapi(p: ProImportPayload, clientId: string): Promise<Pick<ImportResult, 'faturapi' | 'faturapiError'>> {
    if (!p.enel) return { faturapi: 'skipped' }
    const existing = await prisma.faturapiConnection.findFirst({ where: { clientId } })
    if (existing) return { faturapi: 'already_connected' }
    try {
        await new FaturapiAdminService(prisma, new FaturapiClient()).createConnection(clientId, {
            source: p.enel.source,
            credentials: { email: p.enel.login, password: p.enel.password },
        })
        return { faturapi: 'connected' }
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return { faturapi: 'error', faturapiError: message.split(p.enel.password).join('***') }
    }
}
