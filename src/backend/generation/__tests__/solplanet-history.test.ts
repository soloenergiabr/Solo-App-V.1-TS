import axios from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { InverterModel } from '../models/inverter.model'
import { SolplanetProInverterApiRepository } from '../repositories/implementations/solplanet-pro.inverter-api.repository'
import fixtures from './fixtures/solplanet-history.json'

// Respostas reais de /api/plant/production/international/{total,year,month} (usina 5445834, 2026-12-14).
const { axiosRequest, axiosPost, isAxiosError } = vi.hoisted(() => ({
    axiosRequest: vi.fn(),
    axiosPost: vi.fn(),
    isAxiosError: vi.fn(() => false),
}))
vi.mock('axios', () => ({ default: Object.assign(axiosRequest, { post: axiosPost, isAxiosError }), isAxiosError }))

const byPath = (config: { url: string }) => {
    const key = config.url.split('/').pop() as keyof typeof fixtures
    return Promise.resolve({ data: fixtures[key] })
}

describe('Solplanet history', () => {
    const inverter = new InverterModel('inv', 'Solplanet', 'solplanet', '5445834', 'account', 'password', 'https://solplanet.example.test/api')

    beforeEach(() => {
        vi.clearAllMocks()
        axiosPost.mockResolvedValue({ data: { result: { token: 'session-token' } }, headers: {} })
        vi.mocked(axios).mockImplementation(byPath as any)
    })

    it('supports history', () => {
        expect(new SolplanetProInverterApiRepository(inverter).supportsHistory()).toBe(true)
    })

    it('reads yearly totals in kWh from the total chart', async () => {
        const years = await new SolplanetProInverterApiRepository(inverter).getYearlyHistory()
        expect(years).toEqual([{ year: 2026, energyKwh: 25000 }])
        expect(vi.mocked(axios).mock.calls[0][0]).toMatchObject({ url: 'https://solplanet.example.test/api/plant/production/international/total', params: { plantId: '5445834' } })
    })

    it('reads 12 months in kWh from the year chart (MWh)', async () => {
        const months = await new SolplanetProInverterApiRepository(inverter).getMonthlyHistory(2026)
        expect(months).toHaveLength(12)
        expect(months[2]).toEqual({ month: 3, energyKwh: 910 })
        expect(months[7].energyKwh).toBeCloseTo(3210)
        expect(vi.mocked(axios).mock.calls[0][0]).toMatchObject({ params: { plantId: '5445834', date: '2026' } })
    })

    it('reads the days of a month from the month chart (kWh)', async () => {
        const days = await new SolplanetProInverterApiRepository(inverter).getDailyHistory(2026, 4)
        expect(days).toHaveLength(30)
        expect(days[0]).toEqual({ day: 1, energyKwh: 94.6 })
        expect(days[29]).toEqual({ day: 30, energyKwh: 107.7 })
        expect(vi.mocked(axios).mock.calls[0][0]).toMatchObject({ params: { plantId: '5445834', date: '2026-04' } })
    })
})
