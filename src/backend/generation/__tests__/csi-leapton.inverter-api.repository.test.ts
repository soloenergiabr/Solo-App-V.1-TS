import { createDecipheriv, createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { InverterModel } from '../models/inverter.model'
import { CsiInverterApiRepository, hashCsiPassword, parseCsiJson, resetCsiStateForTests } from '../repositories/implementations/csi.inverter-api.repository'
import {
    LeaptonInverterApiRepository,
    encryptLeaptonPassword,
    resetLeaptonStateForTests,
} from '../repositories/implementations/leapton.inverter-api.repository'
import { InverterApiFactory } from '../repositories/inverter-api.factory'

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

const inv = (provider: string, providerId: string) =>
    new InverterModel('inv-1', 'Teste', provider, providerId, 'user@example.com', 'secret', undefined, undefined, {
        providerConfig: { orgId: 1 },
    })

beforeEach(() => {
    vi.clearAllMocks()
    resetCsiStateForTests()
    resetLeaptonStateForTests()
    for (const p of ['CSI', 'LEAPTON']) {
        process.env[`${p}_MIN_GAP_MS`] = '0'
        process.env[`${p}_MAX_GAP_MS`] = '0'
    }
})

describe('CsiInverterApiRepository (SmartEnergy)', () => {
    it('hashes the password with HMAC-SHA512 and keeps 19-digit plant ids exact', async () => {
        expect(hashCsiPassword('x')).toMatch(/^[a-f0-9]{128}$/)
        expect(parseCsiJson('{"plantId":2114711786118312049,"n":[1234567890123456789]}'))
            .toEqual({ plantId: '2114711786118312049', n: ['1234567890123456789'] })
    })

    it('logs in once and reads live kW and today kWh from the portfolio page', async () => {
        const nowUtc = new Date().toISOString().slice(0, 19).replace('T', ' ')
        axiosPost.mockResolvedValue({ data: { code: 200, data: { token: 'tok' } } })
        axiosRequest.mockResolvedValue({ data: { code: 200, data: { totalPages: 1, records: [{
            plantId: '2114711786118312049', plantName: 'Carmona', capacity: 20, status: 1,
            realTimePower: 12.5, realTimePowerUnit: 'kW', dayElectric: 83.2, dayElectricUnit: '度',
            lastReportTimeOrigin: nowUtc, timeZone: 'America/Sao_Paulo',
        }] } } })

        const api = InverterApiFactory.create(inv('csi', '2114711786118312049'))
        expect(api).toBeInstanceOf(CsiInverterApiRepository)
        await expect(api.getRealTimeGeneration()).resolves.toEqual({ power: 12.5, energy: 83.2 })
        await api.getGenerationByDay()
        expect(axiosPost).toHaveBeenCalledTimes(1)
        expect(axiosPost.mock.calls[0][0]).toBe('https://sep-api.csisolar.com/api/ups/user/login')
        expect(axiosPost.mock.calls[0][1]).toMatchObject({ username: 'user@example.com', region: 'GLOBAL' })
        expect(axiosRequest).toHaveBeenCalledTimes(1)
        expect(axiosRequest.mock.calls[0][0].url).toBe('https://sep-api.csisolar.com/api/bps/plant/page')
        await expect(api.listPlants()).resolves.toMatchObject([{ id: '2114711786118312049', name: 'Carmona', status: 'ACTIVE' }])
    })
})

describe('LeaptonInverterApiRepository', () => {
    it('encrypts the password with AES-256-CBC (key sha256(user), iv md5(user))', () => {
        const enc = encryptLeaptonPassword('secret', 'user@example.com')
        const d = createDecipheriv('aes-256-cbc',
            createHash('sha256').update('user@example.com').digest(),
            createHash('md5').update('user@example.com').digest())
        expect(Buffer.concat([d.update(enc, 'base64'), d.final()]).toString()).toBe('secret')
    })

    it('logs in once, reads live power + today kWh, and caches per system', async () => {
        axiosPost.mockResolvedValue({ data: { code: 200, data: { token: 'tok' } } })
        axiosRequest.mockImplementation(async (cfg: any) => {
            if (cfg.url.endsWith('/getLastPowerData')) return { data: { code: 200, data: { ppv: 3450 } } }
            if (cfg.url.endsWith('/getSumDataForCustomer')) return { data: { code: 200, data: { epvtoday: 18.2, epvtotal: 9000 } } }
            throw new Error(`unexpected ${cfg.url}`)
        })
        const api = InverterApiFactory.create(inv('leapton', 'SN123'))
        expect(api).toBeInstanceOf(LeaptonInverterApiRepository)

        await expect(api.getRealTimeGeneration()).resolves.toEqual({ power: 3.45, energy: 18.2 })
        await api.getGenerationByDay()
        expect(axiosPost).toHaveBeenCalledTimes(1)
        expect(axiosPost.mock.calls[0][0]).toBe('https://monitor.byte-watt.com/api/usercenter/cloud/user/login')
        expect(axiosRequest).toHaveBeenCalledTimes(2)
        expect(axiosRequest.mock.calls.every(([cfg]) => cfg.method === 'GET')).toBe(true)
        expect(axiosRequest.mock.calls[0][0].params.sysSn).toBe('SN123')
    })

    it('re-logs in on session-expired code 6069', async () => {
        axiosPost.mockResolvedValue({ data: { code: 200, token: 'tok' } })
        axiosRequest
            .mockResolvedValueOnce({ data: { code: 6069, msg: 'expired' } })
            .mockResolvedValue({ data: { code: 200, data: { total: 1, rows: [{ sysSn: 'SN1', remarkI: 'Casa', emsStatus: 'Fault', popv: 5.5 }] } } })
        const api = new LeaptonInverterApiRepository(inv('leapton', 'SN1'))

        await expect(api.listPlants()).resolves.toEqual([{ id: 'SN1', name: 'Casa', capacityKw: 5.5, status: 'ERROR' }])
        expect(axiosPost).toHaveBeenCalledTimes(2)
        await expect(api.listActiveAlerts()).resolves.toMatchObject([{ plantId: 'SN1', code: 'Fault' }])
    })
})
