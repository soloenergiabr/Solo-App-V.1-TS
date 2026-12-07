import type { PrismaClient } from '@/app/generated/prisma';

/**
 * Confirmação automática de pagamento das faturas de energia.
 *
 * Fontes, da mais forte para a mais fraca:
 *  1. faturapi_webhook   — evento payment.paid da Faturapi.
 *  2. faturapi_paid_flag — a 2ª via baixada pela Faturapi já vem carimbada como paga
 *                          (`parsed.payment.paid === true`).
 *  3. next_invoice       — uma fatura mais nova da mesma UC, emitida depois do vencimento
 *                          desta, não a lista em `parsed.overdueInvoices` (débitos em aberto):
 *                          a distribuidora já registrou o pagamento.
 *
 * Nunca desmarca uma fatura paga e não dispara notificação para confirmações
 * retroativas (só o webhook, que é "ao vivo", notifica).
 */

export type PaymentSource = 'manual' | 'admin' | 'faturapi_webhook' | 'faturapi_paid_flag' | 'next_invoice';

type Obj = Record<string, unknown>;

export interface ReconcilableBill {
    id: string;
    referenceMonth: number;
    referenceYear: number;
    paymentStatus: string;
    dueDate: Date | null;
    faturapiParsed: unknown;
}

const obj = (value: unknown): Obj => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Obj) : {});

function refKey(month: number, year: number) {
    return `${String(month).padStart(2, '0')}/${year}`;
}

function ordinal(bill: Pick<ReconcilableBill, 'referenceMonth' | 'referenceYear'>) {
    return bill.referenceYear * 12 + bill.referenceMonth;
}

/** Carimbo de "pago" na fatura baixada pela Faturapi. */
export function paidFlag(parsed: unknown): boolean {
    return obj(obj(parsed).payment).paid === true;
}

/** Meses (MM/AAAA) em aberto listados na fatura, ou null quando a lista não veio. */
export function overdueMonths(parsed: unknown): Set<string> | null {
    const list = obj(parsed).overdueInvoices;
    if (!Array.isArray(list)) return null;
    const months = new Set<string>();
    for (const item of list) {
        const ref = String(obj(item).referenceMonth ?? '').trim();
        const match = /^(\d{1,2})\/(\d{4})$/.exec(ref);
        if (match) months.add(refKey(Number(match[1]), Number(match[2])));
    }
    return months;
}

function issueDate(parsed: unknown): Date | null {
    const value = obj(obj(parsed).identification).issueDate;
    if (typeof value !== 'string') return null;
    const date = new Date(`${value.slice(0, 10)}T12:00:00Z`);
    return Number.isNaN(date.getTime()) ? null : date;
}

/** Decide quais faturas de UMA UC passam a pagas e por qual fonte. */
export function decidePaidBills(bills: ReconcilableBill[]): Array<{ id: string; source: PaymentSource }> {
    const sorted = [...bills].sort((a, b) => ordinal(a) - ordinal(b));
    const decisions: Array<{ id: string; source: PaymentSource }> = [];

    for (const bill of sorted) {
        if (bill.paymentStatus === 'paga') continue;

        if (paidFlag(bill.faturapiParsed)) {
            decisions.push({ id: bill.id, source: 'faturapi_paid_flag' });
            continue;
        }

        if (!bill.dueDate) continue;
        const key = refKey(bill.referenceMonth, bill.referenceYear);
        const clearedByLater = sorted.some((later) => {
            if (ordinal(later) <= ordinal(bill)) return false;
            const issued = issueDate(later.faturapiParsed);
            // Só vale fatura emitida depois do vencimento desta (antes disso ela nem estaria em aberto).
            if (!issued || issued.getTime() <= bill.dueDate!.getTime()) return false;
            const open = overdueMonths(later.faturapiParsed);
            return open !== null && !open.has(key);
        });
        if (clearedByLater) decisions.push({ id: bill.id, source: 'next_invoice' });
    }

    return decisions;
}

/** Aplica a reconciliação a uma UC. Retorna quantas faturas passaram a pagas. */
export async function reconcileUnitPayments(prisma: PrismaClient, consumerUnitId: string): Promise<number> {
    const bills = await prisma.energyBill.findMany({
        where: { consumerUnitId },
        select: { id: true, referenceMonth: true, referenceYear: true, paymentStatus: true, dueDate: true, faturapiParsed: true },
    });
    const decisions = decidePaidBills(bills);
    for (const { id, source } of decisions) {
        await prisma.energyBill.updateMany({
            where: { id, paymentStatus: { not: 'paga' } },
            data: { paymentStatus: 'paga', paymentSource: source },
        });
    }
    return decisions.length;
}

/** Reconcilia todas as UCs com faturas da Faturapi (idempotente). */
export async function reconcileAllPayments(prisma: PrismaClient): Promise<number> {
    const units = await prisma.energyBill.findMany({
        where: { faturapiInvoiceId: { not: null }, paymentStatus: { not: 'paga' } },
        select: { consumerUnitId: true },
        distinct: ['consumerUnitId'],
    });
    let total = 0;
    for (const { consumerUnitId } of units) {
        total += await reconcileUnitPayments(prisma, consumerUnitId);
    }
    return total;
}
