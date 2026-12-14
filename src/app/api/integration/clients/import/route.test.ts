import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { z } from 'zod'

const importClientFromPro = vi.fn()
class ImportConflictError extends Error {
    constructor(message: string, public details: Record<string, string>) { super(message) }
}
vi.mock('@/backend/integration/import-client.use-case', () => ({ importClientFromPro, ImportConflictError }))

const { POST } = await import('./route')
const { resetRateLimit } = await import('@/backend/integration/service-auth')

const TOKEN = 'tok_test_123'
const body = { client: { name: 'X' }, enel: { login: 'x', password: 'SEGREDO' } }
const req = (headers: Record<string, string> = { authorization: `Bearer ${TOKEN}` }, payload: unknown = body) =>
    new NextRequest('http://localhost/api/integration/clients/import', {
        method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(payload),
    })

let logSpies: ReturnType<typeof vi.spyOn>[] = []
beforeEach(() => {
    process.env.SOLO_PRO_API_TOKEN = TOKEN
    importClientFromPro.mockReset()
    resetRateLimit()
    logSpies = (['log', 'error', 'warn', 'info'] as const).map(m => vi.spyOn(console, m).mockImplementation(() => {}))
})
afterEach(() => logSpies.forEach(s => s.mockRestore()))

const loggedText = () => logSpies.flatMap(s => s.mock.calls).map(args => (args as unknown[]).map(a => (a instanceof Error ? a.message + a.stack : JSON.stringify(a))).join(' ')).join('\n')

describe('POST /api/integration/clients/import', () => {
    it('rejects without token', async () => {
        expect((await POST(req({}))).status).toBe(401)
        expect(importClientFromPro).not.toHaveBeenCalled()
    })

    it('answers 400 with zod issues on invalid payload', async () => {
        importClientFromPro.mockImplementation(() => { z.object({ a: z.string() }).parse({}) })
        const res = await POST(req())
        expect(res.status).toBe(400)
        expect((await res.json()).issues).toBeTruthy()
    })

    it('answers 409 with details on conflict', async () => {
        importClientFromPro.mockRejectedValue(new ImportConflictError('conflito', { byCpf: 'A', byEmail: 'B' }))
        const res = await POST(req())
        expect(res.status).toBe(409)
        expect(await res.json()).toMatchObject({ message: 'conflito', details: { byCpf: 'A', byEmail: 'B' } })
    })

    it('returns the import result', async () => {
        importClientFromPro.mockResolvedValue({ clientId: 'c1' })
        const res = await POST(req())
        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({ clientId: 'c1' })
        expect(importClientFromPro).toHaveBeenCalledWith(body)
    })

    it('never logs the Enel password, even on an unexpected error', async () => {
        importClientFromPro.mockRejectedValue(Object.assign(new Error('falhou'), { payload: body }))
        const res = await POST(req())
        expect(res.status).toBe(500)
        expect(loggedText()).not.toContain('SEGREDO')
    })

    it('answers 400 on a body that is not JSON', async () => {
        const bad = new NextRequest('http://localhost/api/integration/clients/import', {
            method: 'POST', headers: { authorization: `Bearer ${TOKEN}` }, body: '{nope',
        })
        expect((await POST(bad)).status).toBe(400)
    })
})
