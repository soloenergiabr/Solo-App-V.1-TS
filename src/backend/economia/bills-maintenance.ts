import prisma from '@/lib/prisma';
import { reconcileAllPayments } from './bill-payment-reconciliation';
import { recomputeAllEnergyBalances } from './bill-energy-balance';

const DAY_MS = 24 * 60 * 60 * 1000;
let started = false;

/**
 * Manutenção das faturas: confirma pagamentos pelos dados da Faturapi e recalcula o
 * balanço energético (a geração do ciclo chega aos poucos pelo sync dos inversores).
 * Roda um minuto após subir e depois a cada 24h; tudo é idempotente.
 */
export async function runBillsMaintenance(): Promise<void> {
    try {
        const paid = await reconcileAllPayments(prisma);
        const balance = await recomputeAllEnergyBalances(prisma);
        console.log(`[bills-maintenance] ${paid} faturas confirmadas como pagas; balanço em ${balance.ok}/${balance.total} faturas`);
    } catch (error) {
        console.error('[bills-maintenance] falhou:', error);
    }
}

export function startBillsMaintenance(): void {
    if (started || process.env.BILLS_MAINTENANCE_DISABLED === 'true') return;
    started = true;
    setTimeout(() => void runBillsMaintenance(), 60_000);
    setInterval(() => void runBillsMaintenance(), DAY_MS);
}
