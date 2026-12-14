import prisma from '@/lib/prisma'
import { InverterApiFactory } from '@/backend/generation/repositories/inverter-api.factory'
import { ProviderPlant } from '@/backend/generation/models/provider-plant.model'

/**
 * Inventário de todas as usinas das contas de provedor que o Solo App acessa (Sprint 9).
 * O Solo Pro consome este inventário para casar usina ↔ cliente.
 */
export const INVENTORY_PROVIDERS = ['solis', 'solplanet', 'solarman', 'csi', 'leapton', 'hoymiles', 'deye', 'auxsol'] as const

export type InventoryPlant = ProviderPlant & {
    provider: string
    linked: { clientId: string; clientName: string; inverterId: string; plantId: string | null } | null
}

export type InventoryResult = {
    generatedAt: string
    plants: InventoryPlant[]
    errors: { provider: string; message: string }[]
}

const CACHE_TTL_MS = 5 * 60_000
let cache: { at: number; result: InventoryResult } | null = null

export function resetInventoryCache() {
    cache = null
}

export async function getProviderInventory(opts: { force?: boolean; now?: Date } = {}): Promise<InventoryResult> {
    const now = opts.now ?? new Date()
    if (!opts.force && cache && now.getTime() - cache.at < CACHE_TTL_MS) return cache.result

    const plants: InventoryPlant[] = []
    const errors: InventoryResult['errors'] = []

    // Em série: Solarman/CSI bloqueiam a conta com muitas chamadas simultâneas.
    for (const provider of INVENTORY_PROVIDERS) {
        try {
            const list = await InverterApiFactory.createForProvider(provider).listPlants()
            for (const p of list) plants.push({ ...p, provider, linked: null })
        } catch (error) {
            errors.push({ provider, message: error instanceof Error ? error.message : String(error) })
        }
    }

    const inverters = await prisma.inverter.findMany({
        where: { deletedAt: null, provider: { in: [...INVENTORY_PROVIDERS] } },
        select: { id: true, provider: true, providerId: true, providerPlantId: true, plantId: true, clientId: true, client: { select: { name: true } } },
    })
    const byKey = new Map<string, (typeof inverters)[number]>()
    for (const inv of inverters) {
        byKey.set(`${inv.provider}:${inv.providerId}`, inv)
        if (inv.providerPlantId) byKey.set(`${inv.provider}:${inv.providerPlantId}`, inv)
    }
    for (const p of plants) {
        const inv = byKey.get(`${p.provider}:${p.id}`)
        if (inv) p.linked = { clientId: inv.clientId, clientName: inv.client.name, inverterId: inv.id, plantId: inv.plantId }
    }

    const result = { generatedAt: now.toISOString(), plants, errors }
    cache = { at: now.getTime(), result }
    return result
}
