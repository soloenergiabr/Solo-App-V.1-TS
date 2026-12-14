import { NextResponse } from 'next/server'
import { IntegrationHttpError, withIntegration } from '@/backend/integration/service-auth'
import { ImportConflictError, importClientFromPro } from '@/backend/integration/import-client.use-case'

/** Solo Pro → Solo App: cria/atualiza cliente, usina, inversores e UC (Sprint 9). */
export const POST = withIntegration(async (req) => {
    let body: unknown
    try {
        body = await req.json()
    } catch {
        throw new IntegrationHttpError(400, 'Corpo não é JSON válido')
    }
    try {
        return NextResponse.json(await importClientFromPro(body))
    } catch (error) {
        if (error instanceof ImportConflictError) throw new IntegrationHttpError(409, error.message, error.details)
        throw error
    }
})
