import { NextResponse } from 'next/server';
import {
    clientConnectionRoute,
    clientCredentialsSchema,
    updateClientConnectionCredentials,
} from '@/backend/integrations/faturapi/client-connections';

/** Atualiza a senha da Enel (ex.: depois de trocar a senha no site da Enel). */
export const PATCH = clientConnectionRoute<{ connectionId: string }>(async ({ request, params, clientId }) => {
    const input = clientCredentialsSchema.parse(await request.json());
    await updateClientConnectionCredentials(clientId, params.connectionId, input);
    return NextResponse.json({ success: true });
});
