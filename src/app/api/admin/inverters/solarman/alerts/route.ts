import { NextRequest, NextResponse } from 'next/server';
import { AuthMiddleware } from '@/backend/auth/middleware/auth.middleware';
import { withHandle } from '@/app/api/api-utils';
import { InverterApiFactory } from '@/backend/generation/repositories/inverter-api.factory';
import { SolarmanInverterApiRepository } from '@/backend/generation/repositories/implementations/solarman.inverter-api.repository';
import prisma from '@/lib/prisma';

/**
 * Alertas ativos da organização Solarman (todas as usinas em uma chamada),
 * cruzados com os inversores cadastrados (provider = solarman, providerId = id da usina).
 */
const listAlerts = async (request: NextRequest) => {
    const user = await AuthMiddleware.extractUserContext(request);
    if (!user.hasRole('admin') && !user.hasRole('master')) {
        return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
    }

    const repository = InverterApiFactory.createForProvider('solarman') as SolarmanInverterApiRepository;
    const alerts = await repository.listActiveAlerts();

    const inverters = await prisma.inverter.findMany({
        where: { provider: 'solarman', deletedAt: null, providerId: { in: [...new Set(alerts.map(a => a.plantId))] } },
        select: { id: true, name: true, providerId: true, clientId: true, plantId: true },
    });
    const byPlant = new Map(inverters.map((inv: { id: string, name: string | null, providerId: string, clientId: string, plantId: string | null }) => [inv.providerId, inv] as const));

    return NextResponse.json({
        success: true,
        data: alerts.map(alert => ({ ...alert, inverter: byPlant.get(alert.plantId) ?? null })),
    });
};

export const GET = withHandle(listAlerts);
