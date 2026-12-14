import { beforeEach, describe, expect, it, vi } from 'vitest'
import { InverterModel } from '../models/inverter.model'
import { AuxsolInverterApiRepository } from '../repositories/implementations/auxsol.inverter-api.repository'
import fixtures from './fixtures/auxsol-history.json'

// Respostas reais de GET /analysis/plantReport/queryPlantReportByPlantId (usina 87319, 2026-12-14).
// reportType 3 = total (anos), 2 = ano (meses), 1 = mês (dias); dataItems 64 = bit 6 (energia PV).
const BY_TYPE: Record<string, unknown> = { '3': fixtures.total, '2': fixtures.year, '1': fixtures.month }

function repo(over: Partial<InverterModel> = {}) {
    const inverter = new InverterModel('inv', 'Auxsol', 'auxsol', 'SN-123', 'app', 'secret')
    Object.assign(inverter, { providerPlantId: '87319', ...over })
    const r = new AuxsolInverterApiRepository(inverter)
    const request = vi.spyOn(r as any, 'request').mockImplementation(async (config: any) => BY_TYPE[config.params.reportType])
    return { r, request }
}

beforeEach(() => vi.restoreAllMocks())

describe('Auxsol history', () => {
    it('supports history', () => {
        expect(repo().r.supportsHistory()).toBe(true)
    })

    it('reads yearly totals, skipping years without data', async () => {
        const { r, request } = repo()
        expect(await r.getYearlyHistory()).toEqual([{ year: 2026, energyKwh: 7534.88 }])
        expect((request.mock.calls[0] as any)[0]).toMatchObject({
            method: 'GET', url: '/analysis/plantReport/queryPlantReportByPlantId',
            params: { reportType: '3', plantId: 87319, dataItems: 64 },
        })
    })

    it('reads the months of a year, skipping null months', async () => {
        const { r, request } = repo()
        const months = await r.getMonthlyHistory(2026)
        expect(months[0]).toEqual({ month: 5, energyKwh: 0 })
        expect(months).toContainEqual({ month: 8, energyKwh: 1913.08 })
        expect(months.find(m => m.month === 1)).toBeUndefined()
        expect((request.mock.calls[0] as any)[0].params).toMatchObject({ reportType: '2', dataTime: '2026' })
    })

    it('reads the days of a month', async () => {
        const { r, request } = repo()
        const days = await r.getDailyHistory(2026, 8)
        expect(days[0]).toEqual({ day: 1, energyKwh: 63.72 })
        expect((request.mock.calls[0] as any)[0].params).toMatchObject({ reportType: '1', dataTime: '2026-08' })
    })

    it('resolves the inverter SN from the plant when providerId is the numeric plant id (vindo do inventário)', async () => {
        const inverter = new InverterModel('inv', 'Auxsol', 'auxsol', '87319', 'app', 'secret')
        const r = new AuxsolInverterApiRepository(inverter)
        const request = vi.spyOn(r as any, 'request').mockImplementation(async (config: any) => {
            if (config.url === '/archive/inverter/getInverterByPlant/87319') return [{ sn: 'ASG12332213321', plantId: '87319' }]
            return { energyData: { power: 2.5, y: 10 } }
        })

        expect(await r.getRealTimeGeneration()).toEqual({ power: 2.5, energy: 10 })
        expect(request.mock.calls.map((c: any) => c[0].url)).toEqual([
            '/archive/inverter/getInverterByPlant/87319',
            '/analysis/inverterReport/findInverterRealTimeInfoBySn/ASG12332213321',
        ])
        await r.getRealTimeGeneration()
        expect(request).toHaveBeenCalledTimes(3) // SN fica em cache
    })

    it('falls back to providerId when there is no providerPlantId', async () => {
        const { r, request } = repo({ providerPlantId: undefined, providerId: '120693' })
        await r.getYearlyHistory()
        expect((request.mock.calls[0] as any)[0].params.plantId).toBe(120693)
    })
})
