import axios from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { InverterModel } from '../models/inverter.model'
import { HoymilesInverterApiRepository } from '../repositories/implementations/hoymiles.inverter-api.repository'
import fixtures from './fixtures/hoymiles-history.json'

// Respostas reais (protobuf "LineChart") de /pvm-data/api/0/station/data/count_eq_by_* — usina 13635750, 2026-12-14.
vi.mock('axios', () => {
    const post = vi.fn()
    return { default: { post, isAxiosError: () => false }, isAxiosError: () => false }
})

const post = vi.mocked(axios.post)

function repo() {
    const r = new HoymilesInverterApiRepository(new InverterModel('inv', 'Hoymiles', 'hoymiles', String(fixtures.sid)))
    // sessão já aberta: o login não é o que se testa aqui
    Object.assign(r as any, { sessionToken: 'tok', tokenExpiresAt: Date.now() + 3_600_000 })
    return r
}

beforeEach(() => {
    post.mockReset()
    post.mockImplementation(async (url: string) => {
        const key = url.split('/').pop() as 'count_eq_by_total_of_year'
        return { data: Buffer.from(fixtures[key], 'base64'), headers: { 'content-type': 'application/octet-stream' } }
    })
})

describe('Hoymiles history', () => {
    it('supports history', () => {
        expect(repo().supportsHistory()).toBe(true)
    })

    it('decodes yearly totals (Wh → kWh)', async () => {
        expect(await repo().getYearlyHistory()).toEqual([{ year: 2026, energyKwh: 4624.816 }])
        const [url, body, config] = post.mock.calls[0] as any
        expect(url).toMatch(/\/pvm-data\/api\/0\/station\/data\/count_eq_by_total_of_year$/)
        expect(body).toMatchObject({ sid: 13635750 })
        expect(config).toMatchObject({ responseType: 'arraybuffer' })
    })

    it('decodes the 12 months of a year', async () => {
        const months = await repo().getMonthlyHistory(2026)
        expect(months).toHaveLength(12)
        expect(months[4]).toEqual({ month: 5, energyKwh: 87.802 })
        expect(months.reduce((s, m) => s + m.energyKwh, 0)).toBeCloseTo(4624.816, 3)
        expect(post.mock.calls[0][1]).toEqual({ sid: 13635750, date: '2026' })
    })

    it('decodes the days of a month', async () => {
        const days = await repo().getDailyHistory(2026, 8)
        expect(days).toHaveLength(31)
        expect(days[0].day).toBe(1)
        expect(days.every(d => d.energyKwh >= 0)).toBe(true)
        expect(days.reduce((s, d) => s + d.energyKwh, 0)).toBeCloseTo(729.51, 0)
        expect(post.mock.calls[0][1]).toEqual({ sid: 13635750, date: '2026-08' })
    })

    it('returns an empty list when the provider answers with no bytes (month before activation)', async () => {
        post.mockResolvedValueOnce({ data: Buffer.alloc(0), headers: {} } as any)
        expect(await repo().getDailyHistory(2026, 4)).toEqual([])
    })

    it('raises the JSON error the provider sends instead of protobuf', async () => {
        post.mockResolvedValueOnce({
            data: Buffer.from(JSON.stringify({ status: '2', message: 'DTO input error' })),
            headers: { 'content-type': 'application/json;charset=UTF-8' },
        } as any)
        await expect(repo().getMonthlyHistory(2026)).rejects.toThrow('DTO input error')
    })
})
