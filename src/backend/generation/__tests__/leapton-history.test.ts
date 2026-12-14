import { describe, expect, it, vi } from 'vitest'
import { InverterModel } from '../models/inverter.model'
import { LeaptonInverterApiRepository } from '../repositories/implementations/leapton.inverter-api.repository'
import { UnsupportedHistoryError } from '../repositories/inverter-api.repository'

// Leapton/BW Cloud só tem energia por intervalo: GET /api/report/energy/getEnergyStatistics
// {sysSn, beginDate, endDate} → { epvT }. Mês e dia saem de uma chamada por período.
function repo(now = new Date('2026-12-14T15:00:00Z')) {
    vi.useFakeTimers({ now, toFake: ['Date'] })
    const r = new LeaptonInverterApiRepository(new InverterModel('inv', 'Leapton', 'leapton', '17500SS2A5W00384'))
    const request = vi.spyOn(r as any, 'request').mockImplementation(async (_path: any, params: any) => ({
        epvT: params.beginDate.endsWith('-01') && params.endDate !== params.beginDate ? 300 : 10.5,
    }))
    return { r, request }
}

describe('Leapton history', () => {
    it('supports history but has no yearly endpoint', async () => {
        const { r } = repo()
        expect(r.supportsHistory()).toBe(true)
        await expect(r.getYearlyHistory()).rejects.toBeInstanceOf(UnsupportedHistoryError)
        vi.useRealTimers()
    })

    it('asks one range per month and stops at the current month', async () => {
        const { r, request } = repo()
        const months = await r.getMonthlyHistory(2026)
        expect(months).toHaveLength(12)
        expect(months[0]).toEqual({ month: 1, energyKwh: 300 })
        expect(request.mock.calls[0]).toEqual(['/api/report/energy/getEnergyStatistics', { sysSn: '17500SS2A5W00384', stationId: '', beginDate: '2026-01-01', endDate: '2026-01-31' }])
        expect(request.mock.calls[1][1]).toMatchObject({ beginDate: '2026-02-01', endDate: '2026-02-28' })
        expect(request.mock.calls[11][1]).toMatchObject({ beginDate: '2026-12-01', endDate: '2026-12-14' })
        vi.useRealTimers()
    })

    it('asks one range per day, never in the future', async () => {
        const { r, request } = repo()
        const days = await r.getDailyHistory(2026, 12)
        expect(days).toHaveLength(14)
        expect(days[1]).toEqual({ day: 2, energyKwh: 10.5 })
        expect(request.mock.calls[1][1]).toMatchObject({ beginDate: '2026-12-02', endDate: '2026-12-02' })
        vi.useRealTimers()
    })

    it('returns nothing for a future year', async () => {
        const { r, request } = repo()
        expect(await r.getMonthlyHistory(2027)).toEqual([])
        expect(request).not.toHaveBeenCalled()
        vi.useRealTimers()
    })
})
