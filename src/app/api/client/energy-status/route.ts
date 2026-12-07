import { NextRequest, NextResponse } from 'next/server';
import { AuthMiddleware } from '@/backend/auth/middleware/auth.middleware';
import { withHandle } from '@/app/api/api-utils';
import { getEnergyStatus } from '@/backend/economia/energy-status';

/** Dados para a cena do painel de geração: autoconsumo do último ciclo e inversores offline. */
const getEnergyStatusRoute = async (request: NextRequest): Promise<NextResponse> => {
    const user = await AuthMiddleware.requireAuth(request);
    const clientId = user.clientId;
    if (!clientId) return NextResponse.json({ success: false, message: 'Conta de cliente não encontrada' }, { status: 403 });
    const ids = new URL(request.url).searchParams.get('inverterIds');
    const data = await getEnergyStatus(clientId, ids ? ids.split(',').filter(Boolean) : undefined);
    return NextResponse.json({ success: true, data });
};

export const GET = withHandle(getEnergyStatusRoute);
