import { describe, it, expect, vi, beforeEach } from 'vitest'

// generation_unit em memória
type Row = { id: string; inverterId: string; generationUnitType: string; timestamp: Date; energy: number; providerRecordId: string | null }
let rows: Row[] = []
let seq = 0
const prismaFake = {
    generationUnit: {
        findMany: vi.fn(async ({ where }: any) =>
            rows.filter(r => r.inverterId === where.inverterId && where.generationUnitType.in.includes(r.generationUnitType))),
        update: vi.fn(async ({ where, data }: any) => {
            const r = rows.find(x => x.id === where.id)!
            Object.assign(r, data)
            return r
        }),
        upsert: vi.fn(async ({ create }: any) => {
            const r = { id: `gu_${++seq}`, ...create }
            rows.push(r)
            return { id: r.id }
        }),
    },
    inverter: { findUnique: vi.fn(), update: vi.fn() },
}
vi.mock('@/lib/prisma', () => ({ default: prismaFake }))

let fakeApi: any
vi.mock('../repositories/inverter-api.factory', () => ({
    InverterApiFactory: { create: () => fakeApi, createForProvider: () => fakeApi },
}))

const { backfillInverterHistory, canBackfill } = await import('../history-backfill.service')
const { UnsupportedHistoryError } = await import('../repositories/inverter-api.repository')

const inverter = (provider: string) => ({ id: 'inv_1', provider } as any)

/** Adapter com histórico mensal/diário, sem total por ano. */
const monthlyOnlyApi = () => ({
    supportsHistory: () => true,
    getYearlyHistory: vi.fn(async () => { throw new UnsupportedHistoryError('sem anual') }),
    getMonthlyHistory: vi.fn(async (year: number) =>
        Array.from({ length: 12 }, (_, i) => ({ month: i + 1, energyKwh: year === 2025 ? 100 : 200 }))),
    getDailyHistory: vi.fn(async () => [{ day: 1, energyKwh: 5 }, { day: 2, energyKwh: 6 }]),
})

beforeEach(() => {
    rows = []
    seq = 0
})

describe('backfillInverterHistory', () => {
    const from = new Date('2025-03-10T00:00:00Z')
    const now = new Date('2026-02-20T12:00:00Z')

    it('writes months from activation to now, last N months of days, and yearly sums', async () => {
        fakeApi = monthlyOnlyApi()

        const r = await backfillInverterHistory(inverter('leapton'), { from, now, dailyMonths: 2 })

        const months = rows.filter(x => x.generationUnitType === 'month').map(x => x.providerRecordId).sort()
        expect(months[0]).toBe('leapton:month:2025-03')
        expect(months.at(-1)).toBe('leapton:month:2026-02')
        expect(months).toHaveLength(12)
        const days = rows.filter(x => x.generationUnitType === 'day').map(x => x.providerRecordId).sort()
        expect(days).toEqual(['leapton:day:2026-01-01', 'leapton:day:2026-01-02', 'leapton:day:2026-02-01', 'leapton:day:2026-02-02'])
        const y2025 = rows.find(x => x.providerRecordId === 'leapton:year:2025')!
        expect(y2025.energy).toBe(10 * 100) // mar–dez
        const mar = rows.find(x => x.providerRecordId === 'leapton:month:2025-03')!
        expect(mar.timestamp.toISOString()).toBe('2025-03-15T12:00:00.000Z')
        expect(r.created).toBe(rows.length)
        expect(r.updated).toBe(0)
    })

    it('is idempotent: a second run only updates', async () => {
        fakeApi = monthlyOnlyApi()
        await backfillInverterHistory(inverter('leapton'), { from, now, dailyMonths: 2 })
        const count = rows.length

        const r = await backfillInverterHistory(inverter('leapton'), { from, now, dailyMonths: 2 })

        expect(rows.length).toBe(count)
        expect(r.created).toBe(0)
        expect(r.updated).toBe(count)
    })

    it('uses the provider yearly history when it has one (Solarman)', async () => {
        fakeApi = {
            supportsHistory: () => true,
            getYearlyHistory: vi.fn(async () => [{ year: 2024, energyKwh: 9000 }]),
            getMonthlyHistory: vi.fn(async () => [{ month: 6, energyKwh: 800 }]),
            getDailyHistory: vi.fn(async () => []),
        }

        await backfillInverterHistory(inverter('solarman'), { now, dailyMonths: 1 })

        expect(rows.find(x => x.providerRecordId === 'solarman:year:2024')!.energy).toBe(9000)
        expect(fakeApi.getMonthlyHistory).toHaveBeenCalledWith(2024)
        expect(rows.find(x => x.providerRecordId === 'solarman:month:2024-06')).toBeTruthy()
    })

    it('rejects providers without history', async () => {
        fakeApi = { supportsHistory: () => false }
        await expect(backfillInverterHistory(inverter('hoymiles'), { from, now })).rejects.toBeInstanceOf(UnsupportedHistoryError)
        expect(canBackfill('hoymiles')).toBe(false)
    })
})
