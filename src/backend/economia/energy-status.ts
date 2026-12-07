import prisma from '@/lib/prisma';

export interface EnergyStatus {
    /** Parte da geração usada direto na casa no último ciclo de fatura com balanço (0–1). */
    selfConsumptionShare: number | null;
    /** Mês/ano da fatura de onde veio o autoconsumo. */
    shareReference: string | null;
    /** Inversores sem comunicar com o portal (datalogger offline), com a última comunicação. */
    offline: Array<{ inverterId: string; name: string | null; lastDataAt: string }>;
    /** Quantos inversores entraram na conta (para saber se TODOS estão offline). */
    totalInverters: number;
}

type Balance = { status?: string; generationKwh?: number | null; selfConsumptionKwh?: number | null };

export async function getEnergyStatus(clientId: string, inverterIds?: string[]): Promise<EnergyStatus> {
    const [bills, inverters] = await Promise.all([
        prisma.energyBill.findMany({
            where: { clientId, selfConsumptionKwh: { not: null } },
            orderBy: [{ referenceYear: 'desc' }, { referenceMonth: 'desc' }],
            select: { referenceMonth: true, referenceYear: true, energyBalance: true },
            take: 6,
        }),
        prisma.inverter.findMany({
            where: { clientId, deletedAt: null, ...(inverterIds?.length ? { id: { in: inverterIds } } : {}) },
            select: { id: true, name: true, providerStatus: true, providerMetadata: true },
        }),
    ]);

    let selfConsumptionShare: number | null = null;
    let shareReference: string | null = null;
    for (const bill of bills) {
        const balance = bill.energyBalance as Balance | null;
        if (balance?.status === 'ok' && balance.generationKwh && balance.selfConsumptionKwh != null) {
            selfConsumptionShare = Math.min(1, Math.max(0, balance.selfConsumptionKwh / balance.generationKwh));
            shareReference = `${String(bill.referenceMonth).padStart(2, '0')}/${bill.referenceYear}`;
            break;
        }
    }

    const offline = inverters
        .filter((inverter) => inverter.providerStatus === 'offline')
        .map((inverter) => ({
            inverterId: inverter.id,
            name: inverter.name,
            lastDataAt: String((inverter.providerMetadata as { lastDataAt?: string } | null)?.lastDataAt ?? ''),
        }))
        .filter((item) => item.lastDataAt);

    return { selfConsumptionShare, shareReference, offline, totalInverters: inverters.length };
}
