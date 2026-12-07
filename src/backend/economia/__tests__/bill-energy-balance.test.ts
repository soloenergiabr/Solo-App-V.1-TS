import { describe, expect, it } from 'vitest'
import { computeBalance, cycleDays, findHostUnitId, type BalanceInput } from '../bill-energy-balance'

const days = (n: number, kwh: number) => new Map(Array.from({ length: n }, (_, i) => [`2026-10-${String(i + 1).padStart(2, '0')}`, kwh]))

const base: BalanceInput = {
    billingDays: 30,
    dailyGenerationKwh: days(30, 30), // 900 kWh
    gridConsumptionKwh: 250,
    injectedFromBillKwh: null,
    plantCompensatedKwh: 400,
    plantCreditDeltaKwh: 100, // injetou 500
    compensationValue: 310,
    compensatedKwh: 400, // tarifa efetiva 0,775
    tariffTe: 0.21,
    tariffTusd: 0.49,
}

describe('computeBalance', () => {
    it('derives injected from credits, self-consumption and the real savings', () => {
        const b = computeBalance(base)
        expect(b.status).toBe('ok')
        expect(b.generationKwh).toBe(900)
        expect(b.injectedKwh).toBe(500)
        expect(b.injectedMethod).toBe('credits')
        expect(b.selfConsumptionKwh).toBe(400)
        expect(b.realConsumptionKwh).toBe(650)
        expect(b.effectiveTariff).toBe(0.775)
        expect(b.selfConsumptionValue).toBe(310)
        expect(b.realSavings).toBe(620)
    })

    it('prefers the injected energy printed on the bill', () => {
        const b = computeBalance({ ...base, injectedFromBillKwh: 700 })
        expect(b.injectedMethod).toBe('bill')
        expect(b.selfConsumptionKwh).toBe(200)
    })

    it('fills a few missing days with the average but refuses poor coverage', () => {
        expect(computeBalance({ ...base, dailyGenerationKwh: days(27, 30) }).generationKwh).toBe(900)
        const poor = computeBalance({ ...base, dailyGenerationKwh: days(10, 30) })
        expect(poor.status).toBe('insufficient_generation_data')
        expect(poor.selfConsumptionKwh).toBeNull()
        expect(poor.realSavings).toBe(310)
    })

    it('never reports negative self-consumption (injection within the 5% tolerance)', () => {
        expect(computeBalance({ ...base, injectedFromBillKwh: 920 }).selfConsumptionKwh).toBe(0)
    })

    it('flags injection far above generation instead of reporting zero self-consumption', () => {
        const b = computeBalance({ ...base, injectedFromBillKwh: 2000 })
        expect(b.status).toBe('inconsistent_injection')
        expect(b.selfConsumptionKwh).toBeNull()
    })
})

describe('cycleDays', () => {
    it('counts from the previous reading (inclusive) to the current one (exclusive)', () => {
        const d = cycleDays(new Date('2026-10-08'), new Date('2026-11-09'))
        expect(d[0]).toBe('2026-10-08')
        expect(d.at(-1)).toBe('2026-11-08')
        expect(d).toHaveLength(32)
    })
})

describe('inconsistent injection', () => {
    it('does not invent zero self-consumption when the utility counted more injection than the inverter generated', () => {
        const b = computeBalance({ ...base, plantCompensatedKwh: 1585, plantCreditDeltaKwh: -618.5, dailyGenerationKwh: days(30, 24.33) })
        expect(b.status).toBe('inconsistent_injection')
        expect(b.generationKwh).toBeCloseTo(729.9, 0)
        expect(b.injectedKwh).toBe(966.5)
        expect(b.selfConsumptionKwh).toBeNull()
        expect(b.realSavings).toBe(310)
    })
})

describe('findHostUnitId', () => {
    const fake = (units: Array<{ id: string; isGenerator: boolean }>, allocations: Array<{ fromId: string; toId: string }>, credits: Record<string, number> = {}) => ({
        consumerUnit: { findMany: async () => units },
        creditAllocation: { findMany: async () => allocations },
        energyBill: { findFirst: async ({ where }: { where: { consumerUnitId: string } }) => ({ currentCreditsKwh: credits[where.consumerUnitId] ?? null }) },
    }) as never

    it('picks the unit that sends credits in the allocation', async () => {
        const units = ['a', 'b', 'c', 'host'].map((id) => ({ id, isGenerator: true }))
        const allocations = ['a', 'b', 'c'].map((toId) => ({ fromId: 'host', toId }))
        expect(await findHostUnitId(fake(units, allocations), 'p')).toBe('host')
    })

    it('falls back to the only generator, then to the largest credit balance', async () => {
        expect(await findHostUnitId(fake([{ id: 'g', isGenerator: true }, { id: 'c', isGenerator: false }], []), 'p')).toBe('g')
        expect(await findHostUnitId(fake([{ id: 'x', isGenerator: true }, { id: 'y', isGenerator: true }], [], { x: 10, y: 900 }), 'p')).toBe('y')
    })
})
