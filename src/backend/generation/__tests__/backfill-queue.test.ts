import { describe, it, expect, vi, beforeEach } from 'vitest'

const backfillInverterHistory = vi.fn()
const canBackfill = vi.fn()
vi.mock('../history-backfill.service', () => ({ backfillInverterHistory, canBackfill }))

const findById = vi.fn(async (id: string) => ({ id, provider: 'leapton' }))
vi.mock('../repositories/implementations/prisma.inverter.repository', () => ({
    PrismaInverterRepository: class { findById = findById },
}))

const metadata = new Map<string, any>()
const inverterUpdate = vi.fn(async ({ where, data }: any) => { metadata.set(where.id, data.providerMetadata) })
vi.mock('@/lib/prisma', () => ({
    default: {
        inverter: {
            findUnique: vi.fn(async ({ where }: any) => ({ providerMetadata: metadata.get(where.id) ?? { keep: 1 } })),
            update: inverterUpdate,
        },
    },
}))

const { enqueueBackfill, waitForBackfillIdle } = await import('../backfill-queue')

const deferred = () => {
    let resolve!: (v: unknown) => void
    const promise = new Promise(r => { resolve = r })
    return { promise, resolve }
}

beforeEach(() => {
    backfillInverterHistory.mockReset()
    canBackfill.mockReset()
    inverterUpdate.mockClear()
    metadata.clear()
})

describe('enqueueBackfill', () => {
    it('answers unsupported and does nothing for providers without history', async () => {
        canBackfill.mockReturnValue(false)
        expect(enqueueBackfill({ id: 'inv_x', provider: 'hoymiles' })).toBe('unsupported')
        await waitForBackfillIdle()
        expect(backfillInverterHistory).not.toHaveBeenCalled()
    })

    it('runs jobs of the same provider one at a time', async () => {
        canBackfill.mockReturnValue(true)
        const first = deferred()
        backfillInverterHistory.mockImplementationOnce(() => first.promise).mockResolvedValueOnce({ created: 1, updated: 0 })

        expect(enqueueBackfill({ id: 'inv_a', provider: 'leapton' })).toBe('queued')
        expect(enqueueBackfill({ id: 'inv_b', provider: 'leapton' })).toBe('queued')
        await new Promise(r => setTimeout(r, 10))
        expect(backfillInverterHistory).toHaveBeenCalledTimes(1)

        first.resolve({ created: 0, updated: 0 })
        await waitForBackfillIdle()
        expect(backfillInverterHistory).toHaveBeenCalledTimes(2)
    })

    it('records the status in providerMetadata.backfill, keeping the rest', async () => {
        canBackfill.mockReturnValue(true)
        backfillInverterHistory.mockRejectedValueOnce(new Error('HTTP 500'))

        enqueueBackfill({ id: 'inv_c', provider: 'leapton', from: new Date('2025-01-01') })
        await waitForBackfillIdle()

        const statuses = inverterUpdate.mock.calls.map(([arg]: any) => arg.data.providerMetadata.backfill.status)
        expect(statuses).toEqual(['queued', 'running', 'error'])
        const last = metadata.get('inv_c')
        expect(last.keep).toBe(1)
        expect(last.backfill.error).toBe('HTTP 500')
        expect(backfillInverterHistory.mock.calls[0][1].from).toEqual(new Date('2025-01-01'))
    })

    it('keeps the provider queue alive when a status write fails', async () => {
        canBackfill.mockReturnValue(true)
        backfillInverterHistory.mockResolvedValue({ created: 1, updated: 0 })
        inverterUpdate.mockRejectedValueOnce(new Error('db down'))
        const unhandled = vi.fn()
        process.on('unhandledRejection', unhandled)
        enqueueBackfill({ id: 'inv_fail', provider: 'solis' })
        enqueueBackfill({ id: 'inv_ok', provider: 'solis' })
        await waitForBackfillIdle()
        await new Promise(r => setTimeout(r, 10))
        process.off('unhandledRejection', unhandled)
        expect(metadata.get('inv_ok')?.backfill?.status).toBe('done')
        expect(unhandled).not.toHaveBeenCalled()
    })

    it('does not queue the same inverter twice while it is still pending', async () => {
        canBackfill.mockReturnValue(true)
        const gate = deferred()
        backfillInverterHistory.mockImplementation(async () => { await gate.promise; return { created: 0, updated: 0 } })
        expect(enqueueBackfill({ id: 'inv_dup', provider: 'auxsol' })).toBe('queued')
        expect(enqueueBackfill({ id: 'inv_dup', provider: 'auxsol' })).toBe('queued')
        gate.resolve(null)
        await waitForBackfillIdle()
        expect(backfillInverterHistory).toHaveBeenCalledTimes(1)
        // depois de terminar, pode enfileirar de novo
        enqueueBackfill({ id: 'inv_dup', provider: 'auxsol' })
        await waitForBackfillIdle()
        expect(backfillInverterHistory).toHaveBeenCalledTimes(2)
    })
})
