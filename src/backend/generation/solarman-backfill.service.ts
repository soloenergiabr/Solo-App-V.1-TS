import prisma from "@/lib/prisma"
import { InverterApiFactory } from "./repositories/inverter-api.factory"
import { SolarmanInverterApiRepository } from "./repositories/implementations/solarman.inverter-api.repository"
import { InverterModel } from "./models/inverter.model"

type UnitType = 'day' | 'month' | 'year'

export type SolarmanBackfillResult = {
    inverterId: string
    years: number
    months: number
    days: number
    created: number
    updated: number
    apiCalls: number
}

/**
 * Histórico Solarman → generation_unit (ano, mês e dia), idempotente.
 *
 * - Anos: 1 chamada (stats/total). Meses: 1 chamada por ano. Dias: 1 chamada por mês,
 *   só para os últimos `dailyMonths` meses.
 * - Atualiza a linha existente do mesmo período (inclusive as criadas pelo sync, sem
 *   providerRecordId) em vez de duplicar; senão cria com providerRecordId estável.
 * - Timestamps ao meio-dia UTC (09h em Fortaleza) para cair no mesmo dia/mês em qualquer fuso
 *   usado pelas comparações do app.
 */
/** Provedores na nuvem Solarman (mesma API de histórico). */
export const SOLARMAN_FAMILY = ['solarman']

export async function backfillSolarmanHistory(
    inverter: InverterModel,
    { dailyMonths = 12, now = new Date() }: { dailyMonths?: number, now?: Date } = {}
): Promise<SolarmanBackfillResult> {
    if (!SOLARMAN_FAMILY.includes(inverter.provider)) {
        throw new Error(`Backfill Solarman só vale para provider=${SOLARMAN_FAMILY.join('|')} (recebido ${inverter.provider})`)
    }

    const api = InverterApiFactory.create(inverter) as SolarmanInverterApiRepository
    const result: SolarmanBackfillResult = { inverterId: inverter.id, years: 0, months: 0, days: 0, created: 0, updated: 0, apiCalls: 0 }

    const existing = await prisma.generationUnit.findMany({
        where: { inverterId: inverter.id, generationUnitType: { in: ['day', 'month', 'year'] } },
        select: { id: true, generationUnitType: true, timestamp: true },
    })
    const byPeriod = new Map<string, string>()
    for (const unit of existing) {
        byPeriod.set(periodKey(unit.generationUnitType as UnitType, unit.timestamp), unit.id)
    }

    const upsert = async (type: UnitType, timestamp: Date, energy: number, recordId: string) => {
        const key = periodKey(type, timestamp)
        const id = byPeriod.get(key)
        const providerRecordId = `${inverter.provider}:${type}:${recordId}`
        if (id) {
            await prisma.generationUnit.update({
                where: { id },
                data: { energy, providerRecordId, source: `${inverter.provider}_backfill`, timestamp },
            })
            result.updated++
        } else {
            const created = await prisma.generationUnit.upsert({
                where: { inverterId_generationUnitType_providerRecordId: { inverterId: inverter.id, generationUnitType: type, providerRecordId } },
                create: { inverterId: inverter.id, generationUnitType: type, energy, power: 0, providerRecordId, source: `${inverter.provider}_backfill`, timestamp },
                update: { energy, timestamp },
                select: { id: true },
            })
            byPeriod.set(key, created.id)
            result.created++
        }
    }

    const years = await api.getYearlyHistory()
    result.apiCalls++
    for (const { year, energyKwh } of years) {
        await upsert('year', new Date(Date.UTC(year, 6, 1, 12)), energyKwh, String(year))
        result.years++
    }

    for (const { year } of years.sort((a, b) => a.year - b.year)) {
        const months = await api.getMonthlyHistory(year)
        result.apiCalls++
        for (const { month, energyKwh } of months) {
            await upsert('month', new Date(Date.UTC(year, month - 1, 15, 12)), energyKwh, `${year}-${pad(month)}`)
            result.months++
        }
    }

    for (let i = dailyMonths - 1; i >= 0; i--) {
        const ref = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))
        const year = ref.getUTCFullYear()
        const month = ref.getUTCMonth() + 1
        if (!years.some(y => y.year === year)) continue // usina ainda não operava
        const days = await api.getDailyHistory(year, month)
        result.apiCalls++
        for (const { day, energyKwh } of days) {
            await upsert('day', new Date(Date.UTC(year, month - 1, day, 15)), energyKwh, `${year}-${pad(month)}-${pad(day)}`)
            result.days++
        }
    }

    return result
}

function periodKey(type: UnitType, ts: Date): string {
    const y = ts.getUTCFullYear(), m = pad(ts.getUTCMonth() + 1), d = pad(ts.getUTCDate())
    return type === 'year' ? `year:${y}` : type === 'month' ? `month:${y}-${m}` : `day:${y}-${m}-${d}`
}

function pad(n: number): string {
    return String(n).padStart(2, '0')
}
