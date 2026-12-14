import { NextResponse } from 'next/server'
import { withIntegration } from '@/backend/integration/service-auth'
import { getProviderInventory } from '@/backend/integration/provider-inventory.service'

/** Inventário de usinas de todos os provedores, para o Solo Pro (Sprint 9). */
export const GET = withIntegration(async (req) => {
    const force = req.nextUrl.searchParams.get('force') === '1'
    return NextResponse.json(await getProviderInventory({ force }))
})
