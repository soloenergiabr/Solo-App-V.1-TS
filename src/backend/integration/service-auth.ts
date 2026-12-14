import { timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

/**
 * Autenticação e tratamento de erro das rotas /api/integration/* (chamadas pelo Solo Pro).
 * Token de serviço próprio (SOLO_PRO_API_TOKEN), separado da sessão de admin.
 * Não usa withHandle: aquele loga o erro inteiro e as rotas daqui carregam senha da Enel.
 */
export class IntegrationHttpError extends Error {
    constructor(public status: number, message: string, public details?: unknown) {
        super(message)
    }
}

export function requireServiceToken(req: NextRequest): void {
    const expected = process.env.SOLO_PRO_API_TOKEN ?? ''
    if (!expected) throw new IntegrationHttpError(503, 'Integração não configurada')

    const header = req.headers.get('authorization') ?? ''
    const given = header.startsWith('Bearer ') ? header.slice(7) : ''
    const a = Buffer.from(given)
    const b = Buffer.from(expected)
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
        throw new IntegrationHttpError(401, 'Token de serviço inválido')
    }
}

const RATE_LIMIT_PER_MINUTE = 30
const hits = new Map<string, number[]>()

export function resetRateLimit() {
    hits.clear()
}

function checkRateLimit(key: string, now = Date.now()) {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < 60_000)
    if (recent.length >= RATE_LIMIT_PER_MINUTE) throw new IntegrationHttpError(429, 'Muitas requisições')
    recent.push(now)
    hits.set(key, recent)
}

type Handler = (req: NextRequest) => Promise<NextResponse>

/** Envolve uma rota de integração: token, rate limit por rota e erros sem vazar payload em log. */
export function withIntegration(handler: Handler): Handler {
    return async (req) => {
        try {
            requireServiceToken(req)
            checkRateLimit(req.nextUrl.pathname)
            return await handler(req)
        } catch (error) {
            if (error instanceof IntegrationHttpError) {
                return NextResponse.json({ message: error.message, details: error.details }, { status: error.status })
            }
            if (error instanceof z.ZodError) {
                return NextResponse.json({ message: 'Payload inválido', issues: error.issues }, { status: 400 })
            }
            console.error('[integration] erro:', error instanceof Error ? error.message : 'desconhecido')
            return NextResponse.json({ message: 'Erro interno' }, { status: 500 })
        }
    }
}
