import { NextResponse } from 'next/server';
import {
    clientConnectionRoute,
    clientConnectionSchema,
    createClientConnection,
    listClientConnections,
} from '@/backend/integrations/faturapi/client-connections';

/** Conexões Enel do cliente (status, dica do login mascarada e UCs monitoradas). */
export const GET = clientConnectionRoute(async ({ clientId }) => {
    return NextResponse.json({ success: true, data: await listClientConnections(clientId) });
});

/**
 * O titular conecta a própria conta da Enel. A senha segue direto para a Faturapi
 * (criptografada lá) e não é gravada no app; as UCs ficam aguardando a aprovação do admin.
 */
export const POST = clientConnectionRoute(async ({ request, clientId }) => {
    const input = clientConnectionSchema.parse(await request.json());
    const id = await createClientConnection(clientId, input);
    return NextResponse.json({ success: true, data: { id } }, { status: 201 });
});
