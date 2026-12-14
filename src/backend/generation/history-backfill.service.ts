import prisma from "@/lib/prisma"
import { InverterApiFactory } from "./repositories/inverter-api.factory"
import { UnsupportedHistoryError } from "./repositories/inverter-api.repository"
import { InverterModel } from "./models/inverter.model"

type UnitType = 'day' | 'month' | 'year'

export type HistoryBackfillResult = {
    inverterId: string
    years: number
    months: number
    days: number
    created: number
    updated: number
    apiCalls: number
}

/** O provedor expõe histórico? (não faz chamada de rede) */
export function canBackfill(provider: string): boolean {
    try {
        return InverterApiFactory.createForProvider(provider).supportsHistory()
    } catch {
        return false
    }
}

/**
 * Histórico do provedor → generation_unit (ano, mês e dia), idempotente. Vale para qualquer
 * provedor com supportsHistory(); generaliza o backfill que era só do Solarman.
 *
 * - Anos: getYearlyHistory() se o provedor tiver; senão os anos de `from` até `now`, e o total
 *   do ano é a soma dos meses gravados.
 * - Meses: 1 chamada por ano (meses antes de `from` e depois de `now` são descartados).
 * - Dias: 1 chamada por mês, só nos últimos `dailyMonths` meses.
 * - Atualiza a linha existente do mesmo período (inclusive as criadas pelo sync, sem
 *   providerRecordId) em vez de duplicar; senão cria com providerRecordId estável.
 * - Timestamps ao meio-dia UTC (09h em Fortaleza) para cair no mesmo dia/mês em qualquer fuso.
 */
export async function backfillInverterHistory(
    inverter: InverterModel,
    { from, now = new Date(), dailyMonths = 12 }: { from?: Date, now?: Date, dailyMonths?: number } = {}
): Promise<HistoryBackfillResult> {
    const api = InverterApiFactory.create(inverter)
    if (!api.supportsHistory()) throw new UnsupportedHistoryError(`Provedor ${inverter.provider} sem histórico`)

    const result: HistoryBackfillResult = { inverterId: inverter.id, years: 0, months: 0, days: 0, created: 0, updated: 0, apiCalls: 0 }

    const existing = await prisma.generationUnit.findMany({
        where: { inverterId: inverter.id, generationUnitType: { in: ['day', 'month', 'year'] } },
        select: { id: true, generationUnitType: true, timestamp: true },
    })
    const byPeriod = new Map<string, string>()
    for (const unit of existing) byPeriod.set(periodKey(unit.generationUnitType as UnitType, unit.timestamp), unit.id)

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

    let yearly: Array<{ year: number, energyKwh: number }> | null = null
    try {
        yearly = await api.getYearlyHistory()
        result.apiCalls++
    } catch (error) {
        if (!(error instanceof UnsupportedHistoryError)) throw error
    }
    if (!yearly && !from) throw new Error(`Backfill de ${inverter.provider} precisa da data de ativação (from)`)

    const years = yearly
        ? yearly.map(y => y.year).sort((a, b) => a - b)
        : range(from!.getUTCFullYear(), now.getUTCFullYear())
    const firstMonth = from && !yearly ? monthIndex(from) : -Infinity
    const lastMonth = monthIndex(now)

    for (const year of years) {
        const months = (await api.getMonthlyHistory(year))
            .filter(m => {
                const idx = year * 12 + (m.month - 1)
                return idx >= firstMonth && idx <= lastMonth
            })
        result.apiCalls++
        for (const { month, energyKwh } of months) {
            await upsert('month', new Date(Date.UTC(year, month - 1, 15, 12)), energyKwh, `${year}-${pad(month)}`)
            result.months++
        }
        const yearTotal = yearly
            ? yearly.find(y => y.year === year)!.energyKwh
            : months.reduce((sum, m) => sum + m.energyKwh, 0)
        await upsert('year', new Date(Date.UTC(year, 6, 1, 12)), yearTotal, String(year))
        result.years++
    }

    for (let i = dailyMonths - 1; i >= 0; i--) {
        const ref = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))
        const year = ref.getUTCFullYear()
        const month = ref.getUTCMonth() + 1
        if (!years.includes(year)) continue // usina ainda não operava
        if (year * 12 + (month - 1) < firstMonth) continue
        const days = await api.getDailyHistory(year, month)
        result.apiCalls++
        for (const { day, energyKwh } of days) {
            await upsert('day', new Date(Date.UTC(year, month - 1, day, 15)), energyKwh, `${year}-${pad(month)}-${pad(day)}`)
            result.days++
        }
    }

    return result
}

function monthIndex(d: Date): number {
    return d.getUTCFullYear() * 12 + d.getUTCMonth()
}

function range(a: number, b: number): number[] {
    return Array.from({ length: b - a + 1 }, (_, i) => a + i)
}

function periodKey(type: UnitType, ts: Date): string {
    const y = ts.getUTCFullYear(), m = pad(ts.getUTCMonth() + 1), d = pad(ts.getUTCDate())
    return type === 'year' ? `year:${y}` : type === 'month' ? `month:${y}-${m}` : `day:${y}-${m}-${d}`
}

function pad(n: number): string {
    return String(n).padStart(2, '0')
}
