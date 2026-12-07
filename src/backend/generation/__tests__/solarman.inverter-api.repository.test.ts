import { beforeEach, describe, expect, it, vi } from 'vitest'
import { InverterModel } from '../models/inverter.model'
import {
    SolarmanInverterApiRepository,
    resetSolarmanStateForTests,
} from '../repositories/implementations/solarman.inverter-api.repository'

const { axiosRequest, axiosPost, axiosGet, isAxiosError } = vi.hoisted(() => ({
    axiosRequest: vi.fn(),
    axiosPost: vi.fn(),
    axiosGet: vi.fn(),
    isAxiosError: vi.fn((e: any) => Boolean(e?.isAxiosError)),
}))

vi.mock('axios', () => {
    const mockAxios = Object.assign(axiosRequest, { post: axiosPost, get: axiosGet, isAxiosError })
    return { default: mockAxios, isAxiosError }
})

const nowSec = () => Math.floor(Date.now() / 1000)

function station(overrides: Record<string, unknown> = {}) {
    return {
        id: 63346236, name: 'Solar Nova Vida', installedCapacity: 40, networkStatus: 'NORMAL',
        generationPower: 4107, generationValue: 12.5, generationTotal: 92474,
        lastUpdateTime: nowSec() - 120, regionTimezone: 'America/Fortaleza', ...overrides,
    }
}

function inverter(providerId = '63346236') {
    return new InverterModel('inv-1', 'Nova Vida', 'solarman', providerId, 'user@example.com', 'secret', undefined, undefined, {
        providerConfig: { orgId: 157806 },
    })
}

describe('SolarmanInverterApiRepository', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        resetSolarmanStateForTests()
        process.env.SOLARMAN_MIN_GAP_MS = '0'
        process.env.SOLARMAN_MAX_GAP_MS = '0'
        axiosPost.mockResolvedValue({ data: { access_token: 'tok', expires_in: 5183999 } })
    })

    it('logs in with org_id on the legacy oauth endpoint (no captcha)', async () => {
        axiosRequest.mockResolvedValue({ data: { total: 1, data: [station()] } })
        await new SolarmanInverterApiRepository(inverter()).getRealTimeGeneration()

        const [url, body] = axiosPost.mock.calls[0]
        expect(url).toBe('https://globalpro.solarmanpv.com/oauth-s/oauth/token')
        const form = new URLSearchParams(body)
        expect(form.get('org_id')).toBe('157806')
        expect(form.get('grant_type')).toBe('mdc_password')
        expect(form.get('password')).toMatch(/^[a-f0-9]{64}$/)
    })

    it('returns live kW and today kWh from the plant list', async () => {
        axiosRequest.mockResolvedValue({ data: { total: 1, data: [station()] } })
        await expect(new SolarmanInverterApiRepository(inverter()).getRealTimeGeneration())
            .resolves.toEqual({ power: 4.107, energy: 12.5 })
    })

    it('shares one list snapshot and one token across all inverters of the org', async () => {
        axiosRequest.mockResolvedValue({ data: { total: 2, data: [station(), station({ id: 1, generationPower: 1000 })] } })
        const a = await new SolarmanInverterApiRepository(inverter()).getRealTimeGeneration()
        const b = await new SolarmanInverterApiRepository(inverter('1')).getRealTimeGeneration()

        expect(a.power).toBe(4.107)
        expect(b.power).toBe(1)
        expect(axiosPost).toHaveBeenCalledTimes(1)
        expect(axiosRequest).toHaveBeenCalledTimes(1)
    })

    it('ignores stale readings from offline plants', async () => {
        const lastWeek = nowSec() - 7 * 24 * 3600
        axiosRequest.mockResolvedValue({ data: { total: 1, data: [station({ networkStatus: 'ALL_OFFLINE', generationPower: 4900, generationValue: 14.86, lastUpdateTime: lastWeek })] } })
        await expect(new SolarmanInverterApiRepository(inverter()).getRealTimeGeneration())
            .resolves.toEqual({ power: 0, energy: 0 })
    })

    it('re-authenticates once on 401', async () => {
        axiosRequest
            .mockRejectedValueOnce({ isAxiosError: true, response: { status: 401, data: {} } })
            .mockResolvedValueOnce({ data: { total: 1, data: [station()] } })
        await new SolarmanInverterApiRepository(inverter()).getRealTimeGeneration()
        expect(axiosPost).toHaveBeenCalledTimes(2)
    })

    it('paginates the plant list and maps status', async () => {
        const page1 = Array.from({ length: 100 }, (_, i) => station({ id: i + 1 }))
        axiosRequest
            .mockResolvedValueOnce({ data: { total: 101, data: page1 } })
            .mockResolvedValueOnce({ data: { total: 101, data: [station({ id: 999, networkStatus: 'PARTIAL_OFFLINE' })] } })
        const plants = await new SolarmanInverterApiRepository(inverter()).listPlants()
        expect(plants).toHaveLength(101)
        expect(plants[100]).toMatchObject({ id: '999', status: 'WARNING', capacityKw: 40, totalEnergy: 92474 })
    })

    it('reads month total from the stats endpoint', async () => {
        axiosRequest.mockResolvedValue({ data: { statistics: { generationValue: 894.8 } } })
        await expect(new SolarmanInverterApiRepository(inverter()).getGenerationByMonth()).resolves.toBe(894.8)
        expect(axiosRequest.mock.calls[0][0].url).toContain('/maintain-s/history/power/63346236/stats/month')
    })

    it('lists active alerts for the whole org in one call', async () => {
        axiosRequest.mockResolvedValue({ data: { total: 1, data: [{ plantId: 62976700, stationName: 'Solar Petha', deviceSn: 'X1', showName: 'AC_NoUtillity_Fault F35', level: 1, alertTime: 1796549529 }] } })
        const alerts = await new SolarmanInverterApiRepository(inverter()).listActiveAlerts()
        expect(alerts).toEqual([expect.objectContaining({ plantId: '62976700', message: 'AC_NoUtillity_Fault F35', deviceSn: 'X1' })])
        expect(axiosRequest).toHaveBeenCalledTimes(1)
    })

    it('returns the 5-min intraday curve in kW, sorted', async () => {
        axiosRequest.mockResolvedValue({ data: { records: [
            { dateTime: 1796488800, generationPower: 29092 },
            { dateTime: 1796488500, generationPower: 27546 },
            { dateTime: 0, generationPower: 1 },
        ] } })
        const curve = await new SolarmanInverterApiRepository(inverter()).getIntradayCurve(new Date('2026-12-05T15:00:00Z'))
        expect(curve).toEqual([
            { timestamp: new Date(1796488500 * 1000), powerKw: 27.546 },
            { timestamp: new Date(1796488800 * 1000), powerKw: 29.092 },
        ])
        expect(axiosRequest.mock.calls[0][0]).toMatchObject({ params: { year: 2026, month: 12, day: 5 } })
    })
})
