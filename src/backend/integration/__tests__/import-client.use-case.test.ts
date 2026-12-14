import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// ---------------------------------------------------------------- banco em memória
type Row = Record<string, any>
let db: Record<string, Row[]>
let seq = 0
const fieldMatches = (value: any, cond: any): boolean => {
    if (cond === null) return value == null
    if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
        if ('in' in cond) return cond.in.includes(value)
        if ('equals' in cond) {
            return cond.mode === 'insensitive'
                ? String(value ?? '').toLowerCase() === String(cond.equals).toLowerCase()
                : value === cond.equals
        }
    }
    return value === cond
}
const matches = (row: Row, where: Row = {}) => Object.entries(where).every(([k, v]) => fieldMatches(row[k], v))
const table = (name: string) => ({
    findFirst: vi.fn(async ({ where }: any = {}) => db[name].find(r => matches(r, where)) ?? null),
    create: vi.fn(async ({ data }: any) => {
        const row = { id: `${name}_${++seq}`, deletedAt: null, ...data }
        db[name].push(row)
        return row
    }),
    update: vi.fn(async ({ where, data }: any) => {
        const row = db[name].find(r => r.id === where.id)!
        Object.assign(row, data)
        return row
    }),
})
const prismaFake: any = {
    client: table('client'), user: table('user'), plant: table('plant'), inverter: table('inverter'),
    consumerUnit: table('consumerUnit'), faturapiConnection: table('faturapiConnection'), notification: table('notification'),
    $transaction: vi.fn(async (fn: any) => {
        const snapshot = JSON.stringify(db)
        try { return await fn(prismaFake) } catch (e) { db = JSON.parse(snapshot); throw e }
    }),
}
vi.mock('@/lib/prisma', () => ({ default: prismaFake }))

const createConnection = vi.fn()
const updateConnectionCredentials = vi.fn()
vi.mock('@/backend/integrations/faturapi/faturapi-admin.service', () => ({
    FaturapiAdminService: class { createConnection = createConnection; updateConnectionCredentials = updateConnectionCredentials },
}))
vi.mock('@/backend/integrations/faturapi/faturapi.client', () => ({ FaturapiClient: class {} }))

const enqueueBackfill = vi.fn((inv: { provider: string }) => (inv.provider === 'hoymiles' ? 'unsupported' : 'queued'))
vi.mock('@/backend/generation/backfill-queue', () => ({ enqueueBackfill }))

const sendMail = vi.fn()
vi.mock('@/lib/mail', () => ({ sendMail, default: sendMail }))

const { importClientFromPro, ImportConflictError } = await import('../import-client.use-case')

// ---------------------------------------------------------------- payload base
const payload = (over: Record<string, any> = {}) => ({
    source: { proClientId: 7, proPlantId: 70 },
    client: { name: 'Egilson Barroso', cpfCnpj: '123.456.789-00', email: ' Egilson@Mail.com ', phone: '85999990000' },
    plant: { name: 'Egilson Barroso - 8.7 kWp', installedPowerKw: 8.7, city: 'Fortaleza', state: 'CE', activatedAt: '2025-03-10' },
    inverters: [{ provider: 'solplanet', providerId: '5515169', providerPlantId: '5515169', providerPlantName: 'Egilson' }],
    consumerUnit: { installationNumber: '123456' },
    ...over,
})

beforeEach(() => {
    db = { client: [], user: [], plant: [], inverter: [], consumerUnit: [], faturapiConnection: [], notification: [] }
    seq = 0
    createConnection.mockReset()
    createConnection.mockResolvedValue({ id: 'fc_1' })
    updateConnectionCredentials.mockReset()
    enqueueBackfill.mockClear()
    sendMail.mockClear()
})

describe('importClientFromPro', () => {
    it('creates client, user, plant, inverter and generator UC for a new client', async () => {
        const r = await importClientFromPro(payload())

        expect(r.clientCreated).toBe(true)
        const client = db.client[0]
        expect(client).toMatchObject({ name: 'Egilson Barroso', cpfCnpj: '12345678900', email: 'egilson@mail.com', status: 'client' })
        expect(client.indicationCode).toBeTruthy()
        expect(db.user[0]).toMatchObject({ email: 'egilson@mail.com', clientId: client.id })
        expect(db.user[0].password).toMatch(/^\$2[aby]\$/)
        expect(db.plant[0]).toMatchObject({ clientId: client.id, providerPlantId: '5515169', validationStatus: 'approved' })
        expect(db.inverter[0]).toMatchObject({ provider: 'solplanet', providerId: '5515169', plantId: db.plant[0].id, clientId: client.id, syncEnabled: true })
        expect(db.inverter[0].installedAt).toEqual(new Date('2025-03-10'))
        expect(db.consumerUnit[0]).toMatchObject({ installationNumber: '123456', plantId: db.plant[0].id, isGenerator: true })
        expect(r).toMatchObject({ clientId: client.id, plantId: db.plant[0].id, inverterIds: [db.inverter[0].id], consumerUnitId: db.consumerUnit[0].id })
    })

    it('is idempotent when the same payload is sent again', async () => {
        const first = await importClientFromPro(payload())
        const second = await importClientFromPro(payload())

        expect(second.clientCreated).toBe(false)
        expect(second).toMatchObject({ clientId: first.clientId, plantId: first.plantId, inverterIds: first.inverterIds, consumerUnitId: first.consumerUnitId })
        for (const t of ['client', 'user', 'plant', 'inverter', 'consumerUnit']) expect(db[t]).toHaveLength(1)
    })

    it('finds the client by CPF digits, then soloappId, then email', async () => {
        db.client.push({ id: 'c_cpf', name: 'X', cpfCnpj: '12345678900', email: 'old@x.com', deletedAt: null })
        expect((await importClientFromPro(payload({ client: { ...payload().client, email: 'old@x.com' } }))).clientId).toBe('c_cpf')

        db.client = [{ id: 'c_solo', name: 'X', cpfCnpj: '99999999999', email: 'z@x.com', deletedAt: null }]
        db.plant = []; db.inverter = []; db.consumerUnit = []; db.user = []
        const bySolo = await importClientFromPro(payload({ client: { ...payload().client, email: 'z@x.com', soloappId: 'c_solo' } }))
        expect(bySolo.clientId).toBe('c_solo')
        expect(db.client[0].cpfCnpj).toBe('12345678900')

        db.client = [{ id: 'c_mail', name: 'X', cpfCnpj: 'PENDENTE-1', email: 'egilson@mail.com', deletedAt: null }]
        db.plant = []; db.inverter = []; db.consumerUnit = []; db.user = []
        expect((await importClientFromPro(payload())).clientId).toBe('c_mail')
    })

    it('refuses when CPF and email point to different clients, writing nothing', async () => {
        db.client.push({ id: 'A', name: 'A', cpfCnpj: '12345678900', email: 'a@x.com', deletedAt: null })
        db.client.push({ id: 'B', name: 'B', cpfCnpj: '11111111111', email: 'egilson@mail.com', deletedAt: null })

        const err = await importClientFromPro(payload()).catch(e => e)

        expect(err).toBeInstanceOf(ImportConflictError)
        expect(err.details).toEqual({ byCpf: 'A', byEmail: 'B' })
        expect(db.plant).toHaveLength(0)
    })

    it('refuses an inverter that belongs to another client', async () => {
        db.client.push({ id: 'other', name: 'O', cpfCnpj: '22222222222', email: 'o@x.com', deletedAt: null })
        db.inverter.push({ id: 'inv_o', provider: 'solplanet', providerId: '5515169', clientId: 'other', deletedAt: null })

        await expect(importClientFromPro(payload())).rejects.toBeInstanceOf(ImportConflictError)
        expect(db.client).toHaveLength(1)
    })

    it('keeps one client with two plants for a second provider plant', async () => {
        await importClientFromPro(payload())
        await importClientFromPro(payload({
            source: { proClientId: 7, proPlantId: 71 },
            inverters: [{ provider: 'solarman', providerId: '777', providerPlantId: '777' }],
            consumerUnit: undefined,
        }))

        expect(db.client).toHaveLength(1)
        expect(db.plant).toHaveLength(2)
    })

    it('puts every inverter of the payload on the same plant', async () => {
        const r = await importClientFromPro(payload({
            inverters: ['A', 'B', 'C'].map(sn => ({ provider: 'solis', providerId: sn, providerPlantId: 'P1' })),
        }))

        expect(db.inverter).toHaveLength(3)
        expect(new Set(db.inverter.map(i => i.plantId))).toEqual(new Set([r.plantId]))
    })

    it('rejects a CPF/CNPJ that is neither 11 nor 14 digits', async () => {
        await expect(importClientFromPro(payload({ client: { ...payload().client, cpfCnpj: '123' } }))).rejects.toThrow()
    })

    describe('Enel / Faturapi', () => {
        const enel = { login: 'egilson@mail.com', password: 'SEGREDO-ENEL' }

        it('skips Faturapi without Enel login', async () => {
            expect((await importClientFromPro(payload())).faturapi).toBe('skipped')
            expect(createConnection).not.toHaveBeenCalled()
        })

        it('connects with the Enel login', async () => {
            const r = await importClientFromPro(payload({ enel }))
            expect(r.faturapi).toBe('connected')
            expect(createConnection).toHaveBeenCalledWith(r.clientId, { source: 'pessoa', credentials: { email: 'egilson@mail.com', password: 'SEGREDO-ENEL' } })
        })

        it('keeps the client when Faturapi fails, hides the password, and retries on resend', async () => {
            createConnection.mockRejectedValueOnce(new Error('login SEGREDO-ENEL recusado'))

            const r = await importClientFromPro(payload({ enel }))
            expect(r.faturapi).toBe('error')
            expect(r.faturapiError).not.toContain('SEGREDO-ENEL')
            expect(db.client).toHaveLength(1)

            const again = await importClientFromPro(payload({ enel }))
            expect(again.faturapi).toBe('connected')
            expect(createConnection).toHaveBeenCalledTimes(2)
        })

        it('reports already_connected when the client has a Faturapi connection', async () => {
            const r = await importClientFromPro(payload())
            db.faturapiConnection.push({ id: 'fc', clientId: r.clientId })

            expect((await importClientFromPro(payload({ enel }))).faturapi).toBe('already_connected')
            expect(createConnection).not.toHaveBeenCalled()
        })
    })

    it('never notifies the client', async () => {
        await importClientFromPro(payload({ enel: { login: 'a', password: 'b' } }))
        expect(prismaFake.notification.create).not.toHaveBeenCalled()
        expect(sendMail).not.toHaveBeenCalled()
    })

    it('enqueues history backfill per inverter with the activation date', async () => {
        const r = await importClientFromPro(payload({
            inverters: [{ provider: 'solplanet', providerId: 'S1' }, { provider: 'hoymiles', providerId: 'H1' }],
        }))

        expect(r.backfill).toEqual({ [r.inverterIds[0]]: 'queued', [r.inverterIds[1]]: 'unsupported' })
        expect(enqueueBackfill).toHaveBeenCalledWith({ id: r.inverterIds[0], provider: 'solplanet', from: new Date('2025-03-10') })
    })

    // ------------------------------------------------ correções da revisão final
    it('accepts the exact payload Solo Pro builds (contract)', async () => {
        const { ProImportPayloadSchema } = await import('../import-client.schema')
        const fixture = JSON.parse(readFileSync(join(__dirname, 'fixtures/pro-import-payload.json'), 'utf8'))
        expect(ProImportPayloadSchema.safeParse(fixture).success).toBe(true)
    })

    it('reuses a client stored with formatted CPF and mixed-case e-mail', async () => {
        db.client.push({ id: 'c_old', name: 'Egilson', cpfCnpj: '123.456.789-00', email: 'Egilson@Mail.com', deletedAt: null })
        db.user.push({ id: 'u_old', email: 'Egilson@Mail.com', clientId: 'c_old', deletedAt: null })
        const r = await importClientFromPro(payload())
        expect(r.clientId).toBe('c_old')
        expect(r.clientCreated).toBe(false)
        expect(db.client).toHaveLength(1)
        expect(db.user).toHaveLength(1)
        expect(db.client[0].cpfCnpj).toBe('12345678900')
    })

    it('keeps the same plant when a resend lists the inverters in another order', async () => {
        const two = [
            { provider: 'hoymiles', providerId: 'A', providerPlantId: 'A' },
            { provider: 'hoymiles', providerId: 'B', providerPlantId: 'B' },
        ]
        const first = await importClientFromPro(payload({ inverters: two }))
        const second = await importClientFromPro(payload({ inverters: [two[1], two[0]] }))
        expect(second.plantId).toBe(first.plantId)
        expect(db.plant).toHaveLength(1)
    })

    it('updates Enel credentials when the existing connection needs them', async () => {
        db.faturapiConnection.push({ id: 'x', clientId: 'client_PLACEHOLDER', faturapiConnectionId: 'fc_9', status: 'needs_credentials', deletedAt: null })
        const enel = { login: 'egilson@mail.com', password: 'nova', source: 'pessoa' }
        const first = await importClientFromPro(payload())
        db.faturapiConnection[0].clientId = first.clientId
        const r = await importClientFromPro(payload({ enel }))
        expect(r.faturapi).toBe('credentials_updated')
        expect(updateConnectionCredentials).toHaveBeenCalledWith(first.clientId, 'fc_9', { email: 'egilson@mail.com', password: 'nova' })
        expect(createConnection).not.toHaveBeenCalled()
    })

    it('leaves a healthy connection alone', async () => {
        const first = await importClientFromPro(payload())
        db.faturapiConnection.push({ id: 'x', clientId: first.clientId, faturapiConnectionId: 'fc_9', status: 'active', deletedAt: null })
        const r = await importClientFromPro(payload({ enel: { login: 'egilson@mail.com', password: 'x', source: 'pessoa' } }))
        expect(r.faturapi).toBe('already_connected')
        expect(updateConnectionCredentials).not.toHaveBeenCalled()
    })
})
