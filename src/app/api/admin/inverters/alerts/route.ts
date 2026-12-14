import { NextRequest, NextResponse } from 'next/server';
import { AuthMiddleware } from '@/backend/auth/middleware/auth.middleware';
import { withHandle } from '@/app/api/api-utils';
import { InverterApiFactory } from '@/backend/generation/repositories/inverter-api.factory';
import { ProviderAlert } from '@/backend/generation/models/provider-plant.model';
import prisma from '@/lib/prisma';

/** Provedores com feed de alertas da carteira inteira em poucas chamadas (nunca usina por usina). */
const ALERT_PROVIDERS = ['solarman', 'csi', 'leapton'] as const;
type AlertProvider = typeof ALERT_PROVIDERS[number];

/**
 * GET /api/admin/inverters/alerts?provider=solarman|csi|leapton
 * Alertas ativos do provedor, cruzados com os inversores cadastrados (providerId = id da usina/sysSn).
 */
const listAlerts = async (request: NextRequest) => {
    const user = await AuthMiddleware.extractUserContext(request);
    if (!user.hasRole('admin') && !user.hasRole('master')) {
        return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
    }

    const provider = (request.nextUrl.searchParams.get('provider') ?? 'solarman').toLowerCase() as AlertProvider;
    if (!ALERT_PROVIDERS.includes(provider)) {
        return NextResponse.json({ success: false, message: `provider deve ser ${ALERT_PROVIDERS.join(', ')}` }, { status: 400 });
    }

    const repository = InverterApiFactory.createForProvider(provider) as unknown as { listActiveAlerts(): Promise<ProviderAlert[]> };
    const alerts = await repository.listActiveAlerts();

    const inverters = await prisma.inverter.findMany({
        where: { provider, deletedAt: null, providerId: { in: [...new Set(alerts.map(a => a.plantId))] } },
        select: { id: true, name: true, providerId: true, clientId: true, plantId: true },
    });
    const byPlant = new Map(inverters.map((inv: { id: string, name: string | null, providerId: string, clientId: string, plantId: string | null }) => [inv.providerId, inv] as const));

    return NextResponse.json({
        success: true,
        provider,
        data: alerts.map(alert => ({ ...alert, inverter: byPlant.get(alert.plantId) ?? null })),
    });
};

export const GET = withHandle(listAlerts);
