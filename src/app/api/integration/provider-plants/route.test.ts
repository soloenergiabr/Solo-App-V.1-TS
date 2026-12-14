import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const getProviderInventory = vi.fn()
vi.mock('@/backend/integration/provider-inventory.service', () => ({ getProviderInventory }))

const { GET } = await import('./route')
const { resetRateLimit } = await import('@/backend/integration/service-auth')

const TOKEN = 'tok_test_123'
const req = (headers: Record<string, string> = {}, query = '') =>
    new NextRequest(`http://localhost/api/integration/provider-plants${query}`, { headers })
const auth = { authorization: `Bearer ${TOKEN}` }

beforeEach(() => {
    process.env.SOLO_PRO_API_TOKEN = TOKEN
    getProviderInventory.mockReset()
    getProviderInventory.mockResolvedValue({ generatedAt: 'x', plants: [], errors: [] })
    resetRateLimit()
})

describe('GET /api/integration/provider-plants', () => {
    it('rejects a request without token', async () => {
        const res = await GET(req())
        expect(res.status).toBe(401)
        expect(getProviderInventory).not.toHaveBeenCalled()
    })

    it('rejects a wrong token', async () => {
        const res = await GET(req({ authorization: 'Bearer outro' }))
        expect(res.status).toBe(401)
    })

    it('answers 503 when the token is not configured', async () => {
        process.env.SOLO_PRO_API_TOKEN = ''
        const res = await GET(req(auth))
        expect(res.status).toBe(503)
    })

    it('returns the inventory with the right token', async () => {
        const res = await GET(req(auth))
        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({ generatedAt: 'x', plants: [], errors: [] })
        expect(getProviderInventory).toHaveBeenCalledWith({ force: false })
    })

    it('passes force=1 through', async () => {
        await GET(req(auth, '?force=1'))
        expect(getProviderInventory).toHaveBeenCalledWith({ force: true })
    })

    it('limits to 30 calls per minute', async () => {
        for (let i = 0; i < 30; i++) expect((await GET(req(auth))).status).toBe(200)
        expect((await GET(req(auth))).status).toBe(429)
    })
})
