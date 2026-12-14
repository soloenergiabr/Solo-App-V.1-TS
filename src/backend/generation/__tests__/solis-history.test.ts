import { afterEach, describe, expect, it, vi } from 'vitest'
import { InverterModel } from '../models/inverter.model'
import { SolisInverterApiRepository } from '../repositories/implementations/solis.inverter-api.repository'
import fixtures from './fixtures/solis-history.json'

// Respostas reais da SolisCloud v1 (inversor 1308675217947068400, 2026-12-14):
// inverterAll → anos, inverterYear {year} → meses, inverterMonth {month} → dias. `energy` vem em kWh
// (energyStr/energyPec são só a unidade de exibição: 3483 "MWh" × 0.001 = 3,483 MWh = 3483 kWh).
const BY_PATH: Record<string, unknown> = {
    '/v1/api/inverterAll': fixtures.all,
    '/v1/api/inverterYear': fixtures.year,
    '/v1/api/inverterMonth': fixtures.month,
}

function repo(inverter = new InverterModel('inv', 'Solis', 'solis', '1308675217947068400', 'key', 'secret', 'https://api.soliscloud.com:9003')) {
    const r = new SolisInverterApiRepository(inverter)
    const post = vi.spyOn(r as any, 'postToSolis').mockImplementation(async (path: any) => BY_PATH[path])
    return { r, post }
}

afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
})

describe('Solis history', () => {
    it('supports history', () => {
        expect(repo().r.supportsHistory()).toBe(true)
    })

    it('reads yearly totals in kWh', async () => {
        const { r, post } = repo()
        expect(await r.getYearlyHistory()).toEqual([
            { year: 2023, energyKwh: 3483 }, { year: 2024, energyKwh: 11636.4 }, { year: 2025, energyKwh: 517 }, { year: 2026, energyKwh: 0 },
        ])
        expect(post.mock.calls[0][0]).toBe('/v1/api/inverterAll')
        expect(post.mock.calls[0][1]).toEqual({ id: '1308675217947068400', money: 'BRL', timeZone: -3 })
    })

    it('reads the 12 months of a year', async () => {
        const { r, post } = repo()
        const months = await r.getMonthlyHistory(2024)
        expect(months).toHaveLength(12)
        expect(months[0]).toEqual({ month: 1, energyKwh: 1052 })
        expect(post.mock.calls[0][1]).toMatchObject({ year: '2024' })
    })

    it('reads the days of a month', async () => {
        const { r, post } = repo()
        const days = await r.getDailyHistory(2024, 6)
        expect(days).toHaveLength(30)
        expect(days[0]).toEqual({ day: 1, energyKwh: 29.5 })
        expect(post.mock.calls[0][1]).toMatchObject({ month: '2024-06' })
    })

    it('raises the Solis error message when the call is rejected', async () => {
        const { r, post } = repo()
        post.mockResolvedValueOnce({ success: true, code: 'I0000', msg: 'The necessary parameters are empty or invalid', data: null })
        await expect(r.getMonthlyHistory(2024)).rejects.toThrow('The necessary parameters are empty or invalid')
    })

    it('uses the admin API key when the inverter has none (created from the inventory)', async () => {
        vi.stubEnv('SOLIS_ADMIN_API_KEY', 'admin-key')
        vi.stubEnv('SOLIS_ADMIN_API_SECRET', 'admin-secret')
        const { r, post } = repo(new InverterModel('inv', 'Solis', 'solis', '1308675217947068400'))
        await r.getYearlyHistory()
        const used = post.mock.calls[0][2] as InverterModel
        expect(used.providerApiKey).toBe('admin-key')
        expect(used.providerId).toBe('1308675217947068400')
    })

    it('live sync also falls back to the admin API key', async () => {
        vi.stubEnv('SOLIS_ADMIN_API_KEY', 'admin-key')
        vi.stubEnv('SOLIS_ADMIN_API_SECRET', 'admin-secret')
        const { r, post } = repo(new InverterModel('inv', 'Solis', 'solis', '1308675217947068400'))
        post.mockResolvedValueOnce({ success: true, code: '0', data: { pac: 3.2, eToday: 12 } })
        expect(await r.getRealTimeGeneration()).toEqual({ power: 3.2, energy: 12 })
        expect((post.mock.calls[0][2] as InverterModel).providerApiKey).toBe('admin-key')
    })
})
