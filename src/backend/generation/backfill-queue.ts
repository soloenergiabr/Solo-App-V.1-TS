import prisma from "@/lib/prisma"
import { backfillInverterHistory, canBackfill } from "./history-backfill.service"
import { PrismaInverterRepository } from "./repositories/implementations/prisma.inverter.repository"

export type BackfillStatus = {
    status: 'queued' | 'running' | 'done' | 'error'
    updatedAt: string
    finishedAt?: string
    error?: string
    created?: number
    updated?: number
}

/**
 * Fila em memória do backfill de histórico: 1 job por vez por provedor (as contas bloqueiam com
 * rajadas). O status fica em inverter.providerMetadata.backfill. Reinício do servidor perde a
 * fila; o job é idempotente e pode ser reenfileirado (reenviar o cliente pelo Solo Pro).
 */
const chains = new Map<string, Promise<void>>()
/** Inversores na fila ou rodando: reenviar o cliente não refaz o histórico inteiro de novo. */
const pending = new Set<string>()

export function enqueueBackfill(inv: { id: string; provider: string; from?: Date }): 'queued' | 'unsupported' {
    if (!canBackfill(inv.provider)) return 'unsupported'
    if (pending.has(inv.id)) return 'queued'
    pending.add(inv.id)

    // Falha ao gravar o status não pode derrubar a fila do provedor (rejeição sem handler).
    const queued = setStatus(inv.id, { status: 'queued' }).catch((e) => console.error(`[backfill] status ${inv.id}: ${e instanceof Error ? e.message : e}`))
    const previous = (chains.get(inv.provider) ?? Promise.resolve()).catch(() => {})
    const next = previous
        .then(() => queued)
        .then(() => run(inv))
        .finally(() => pending.delete(inv.id))
    chains.set(inv.provider, next)
    return 'queued'
}

/** Para testes e scripts: espera todas as filas esvaziarem. */
export async function waitForBackfillIdle(): Promise<void> {
    let seen: Promise<void>[]
    do {
        seen = [...chains.values()]
        await Promise.all(seen)
    } while ([...chains.values()].some((p, i) => p !== seen[i]))
}

async function run(inv: { id: string; provider: string; from?: Date }) {
    try {
        await setStatus(inv.id, { status: 'running' }).catch(() => {})
        const inverter = await new PrismaInverterRepository(prisma).findById(inv.id)
        const r = await backfillInverterHistory(inverter, { from: inv.from })
        await setStatus(inv.id, { status: 'done', finishedAt: new Date().toISOString(), created: r.created, updated: r.updated })
        console.log(`[backfill] ${inv.provider} ${inv.id}: ${r.created} criados, ${r.updated} atualizados`)
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        await setStatus(inv.id, { status: 'error', finishedAt: new Date().toISOString(), error: message }).catch(() => {})
        console.error(`[backfill] ${inv.provider} ${inv.id} falhou: ${message}`)
    }
}

async function setStatus(inverterId: string, status: Omit<BackfillStatus, 'updatedAt'>) {
    const current = await prisma.inverter.findUnique({ where: { id: inverterId }, select: { providerMetadata: true } })
    const metadata = (current?.providerMetadata && typeof current.providerMetadata === 'object' ? current.providerMetadata : {}) as Record<string, unknown>
    await prisma.inverter.update({
        where: { id: inverterId },
        data: { providerMetadata: { ...metadata, backfill: { ...status, updatedAt: new Date().toISOString() } } },
    })
}
