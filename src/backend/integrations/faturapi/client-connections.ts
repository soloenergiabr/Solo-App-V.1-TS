import { NextRequest, NextResponse } from 'next/server';
import { ZodError, z } from 'zod';
import { AuthMiddleware } from '@/backend/auth/middleware/auth.middleware';
import { resolveAccessibleUnitIds } from '@/backend/controle/scope';
import prisma from '@/lib/prisma';
import { FaturapiError } from './faturapi.client';
import { FaturapiAdminError } from './faturapi-admin.service';
import { faturapiAdminService } from './faturapi-admin-route';

/** Limite de conexões aguardando revisão por cliente (evita abuso/cobrança na Faturapi). */
export const MAX_PENDING_CLIENT_CONNECTIONS = 3;

export const clientConnectionSchema = z.object({
    source: z.enum(['pessoa', 'empresa']).default('pessoa'),
    email: z.string().trim().min(3).max(200),
    password: z.string().min(1).max(200),
});

export const clientCredentialsSchema = z.object({
    email: z.string().trim().min(3).max(200),
    password: z.string().min(1).max(200),
});

type ClientHandler<P> = (args: { request: NextRequest; params: P; clientId: string }) => Promise<NextResponse>;

/**
 * Rota do cliente para a conexão Enel: só o titular (não o pagador de uma UC)
 * pode conectar a conta da distribuidora do próprio cliente.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function clientConnectionRoute<P = Record<string, string>>(handler: ClientHandler<P>) {
    return async (request: NextRequest, context: { params: Promise<any> }): Promise<NextResponse> => {
        let clientId: string | undefined;
        try {
            const user = await AuthMiddleware.requireAuth(request);
            clientId = user.clientId ?? undefined;
            if (!clientId) return NextResponse.json({ success: false, message: 'Conta de cliente não encontrada' }, { status: 403 });
            const scope = await resolveAccessibleUnitIds(user.userId);
            if (scope !== 'all') {
                return NextResponse.json({ success: false, message: 'Só o titular pode conectar a conta da Enel' }, { status: 403 });
            }
        } catch (error) {
            return NextResponse.json({ success: false, message: error instanceof Error ? error.message : 'Não autenticado' }, { status: 401 });
        }

        try {
            return await handler({ request, params: (await context.params) as P, clientId });
        } catch (error) {
            if (error instanceof ZodError) {
                return NextResponse.json({ success: false, message: 'Preencha e-mail e senha da Enel' }, { status: 400 });
            }
            if (error instanceof FaturapiAdminError) {
                return NextResponse.json({ success: false, message: error.message }, { status: error.status });
            }
            if (error instanceof FaturapiError) {
                console.error('[Enel cliente] Faturapi recusou:', error.status, error.code);
                const status = error.status === 400 || error.status === 422 ? 400 : 502;
                return NextResponse.json({ success: false, message: 'Não foi possível conectar agora. Tente novamente em alguns minutos.' }, { status });
            }
            console.error('[Enel cliente] erro inesperado:', error);
            return NextResponse.json({ success: false, message: 'Erro interno' }, { status: 500 });
        }
    };
}

/** O que o cliente pode ver da conexão (nunca credenciais, só a dica mascarada). */
export async function listClientConnections(clientId: string) {
    const records = await prisma.faturapiConnection.findMany({
        where: { clientId },
        orderBy: { createdAt: 'desc' },
        select: {
            faturapiConnectionId: true, source: true, status: true, credentialsHint: true,
            lastSyncAt: true, lastError: true, origin: true, reviewedAt: true, createdAt: true,
        },
    });
    const monitored = await prisma.consumerUnit.groupBy({
        by: ['faturapiConnectionId'],
        where: { clientId, deletedAt: null, faturapiConnectionId: { in: records.map((r) => r.faturapiConnectionId) } },
        _count: { _all: true },
    });
    const countByConnection = new Map(monitored.map((m) => [m.faturapiConnectionId, m._count._all]));
    return records.map((record) => {
        const error = record.lastError as { message?: string } | null;
        return {
            id: record.faturapiConnectionId,
            source: record.source,
            status: record.status,
            credentialsHint: record.credentialsHint,
            lastSyncAt: record.lastSyncAt,
            lastErrorMessage: error?.message ?? null,
            origin: record.origin,
            awaitingReview: record.origin === 'client' && !record.reviewedAt,
            monitoredUnits: countByConnection.get(record.faturapiConnectionId) ?? 0,
            createdAt: record.createdAt,
        };
    });
}

export async function createClientConnection(clientId: string, input: z.infer<typeof clientConnectionSchema>) {
    const pending = await prisma.faturapiConnection.count({ where: { clientId, origin: 'client', reviewedAt: null } });
    if (pending >= MAX_PENDING_CLIENT_CONNECTIONS) {
        throw new FaturapiAdminError(429, 'Você já tem conexões aguardando a revisão da nossa equipe.');
    }
    const email = input.email.toLowerCase();
    const service = faturapiAdminService();
    const record = await service.createConnection(
        clientId,
        { source: input.source, credentials: { email, password: input.password } },
        'client',
    );
    return record.faturapiConnectionId;
}

export async function updateClientConnectionCredentials(clientId: string, connectionId: string, input: z.infer<typeof clientCredentialsSchema>) {
    await faturapiAdminService().updateConnectionCredentials(clientId, connectionId, {
        email: input.email.toLowerCase(),
        password: input.password,
    });
}
