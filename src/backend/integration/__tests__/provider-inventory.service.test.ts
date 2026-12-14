import { describe, it, expect, vi, beforeEach } from 'vitest'

const listPlantsByProvider: Record<string, () => Promise<unknown[]>> = {}
const createForProvider = vi.fn((provider: string) => ({
    listPlants: () => (listPlantsByProvider[provider] ?? (async () => []))(),
}))
const inverterFindMany = vi.fn()

vi.mock('@/backend/generation/repositories/inverter-api.factory', () => ({
    InverterApiFactory: { createForProvider },
}))
vi.mock('@/lib/prisma', () => ({
    default: { inverter: { findMany: inverterFindMany } },
}))

const { getProviderInventory, INVENTORY_PROVIDERS, resetInventoryCache } = await import('../provider-inventory.service')

const plant = (id: string, name: string) => ({ id, name, status: 'ACTIVE' as const, capacityKw: 10 })

beforeEach(() => {
    for (const k of Object.keys(listPlantsByProvider)) delete listPlantsByProvider[k]
    createForProvider.mockClear()
    inverterFindMany.mockReset()
    inverterFindMany.mockResolvedValue([])
    resetInventoryCache()
})

describe('getProviderInventory', () => {
    it('lists every provider and keeps going when one fails', async () => {
        listPlantsByProvider.solarman = async () => [plant('3113634', 'Samia'), plant('999', 'Outra')]
        listPlantsByProvider.csi = async () => { throw new Error('USER_LOCKED') }

        const result = await getProviderInventory()

        expect(INVENTORY_PROVIDERS).toEqual(['solis', 'solplanet', 'solarman', 'csi', 'leapton', 'hoymiles', 'deye', 'auxsol'])
        expect(createForProvider).toHaveBeenCalledTimes(INVENTORY_PROVIDERS.length)
        expect(result.plants).toHaveLength(2)
        expect(result.plants[0].provider).toBe('solarman')
        expect(result.errors).toContainEqual({ provider: 'csi', message: 'USER_LOCKED' })
    })

    it('marks plants already linked to a Solo App client', async () => {
        listPlantsByProvider.solarman = async () => [plant('3113634', 'Samia'), plant('999', 'Outra')]
        inverterFindMany.mockResolvedValue([
            { id: 'inverter_1', provider: 'solarman', providerId: '3113634', providerPlantId: null, plantId: 'plant_1', clientId: 'client_1', client: { name: 'Samia' } },
        ])

        const result = await getProviderInventory()

        const samia = result.plants.find((p) => p.id === '3113634')!
        expect(samia.linked).toEqual({ clientId: 'client_1', clientName: 'Samia', inverterId: 'inverter_1', plantId: 'plant_1' })
        expect(result.plants.find((p) => p.id === '999')!.linked).toBeNull()
        expect(inverterFindMany.mock.calls[0][0].where.deletedAt).toBeNull()
    })

    it('links by providerPlantId too', async () => {
        listPlantsByProvider.leapton = async () => [plant('SYS1', 'BW')]
        inverterFindMany.mockResolvedValue([
            { id: 'inverter_2', provider: 'leapton', providerId: 'SN-A', providerPlantId: 'SYS1', plantId: null, clientId: 'client_2', client: { name: 'Lanna' } },
        ])

        const result = await getProviderInventory()

        expect(result.plants[0].linked?.clientId).toBe('client_2')
    })

    it('caches for 5 minutes unless forced', async () => {
        const t0 = new Date('2026-12-14T10:00:00Z')
        await getProviderInventory({ now: t0 })
        await getProviderInventory({ now: new Date(t0.getTime() + 4 * 60_000) })
        expect(createForProvider).toHaveBeenCalledTimes(INVENTORY_PROVIDERS.length)

        await getProviderInventory({ now: new Date(t0.getTime() + 4 * 60_000), force: true })
        expect(createForProvider).toHaveBeenCalledTimes(INVENTORY_PROVIDERS.length * 2)

        await getProviderInventory({ now: new Date(t0.getTime() + 10 * 60_000) })
        expect(createForProvider).toHaveBeenCalledTimes(INVENTORY_PROVIDERS.length * 3)
    })
})
