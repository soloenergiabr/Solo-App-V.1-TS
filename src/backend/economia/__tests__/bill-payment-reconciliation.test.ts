import { describe, expect, it } from 'vitest'
import { decidePaidBills, type ReconcilableBill } from '../bill-payment-reconciliation'

const bill = (month: number, opts: Partial<ReconcilableBill> & { paid?: boolean; issue?: string; overdue?: string[] | null } = {}): ReconcilableBill => ({
    id: `b${month}`,
    referenceMonth: month,
    referenceYear: 2026,
    paymentStatus: opts.paymentStatus ?? 'a_pagar',
    dueDate: opts.dueDate ?? new Date(`2026-${String(month + 1).padStart(2, '0')}-05T00:00:00Z`),
    faturapiParsed: {
        payment: { paid: opts.paid ?? false },
        identification: { issueDate: opts.issue ?? `2026-${String(month + 1).padStart(2, '0')}-10` },
        ...(opts.overdue === null ? {} : { overdueInvoices: (opts.overdue ?? []).map((referenceMonth) => ({ referenceMonth, amount: 10 })) }),
    },
})

describe('decidePaidBills', () => {
    it('trusts the paid stamp on the downloaded bill', () => {
        expect(decidePaidBills([bill(7, { paid: true })])).toEqual([{ id: 'b7', source: 'faturapi_paid_flag' }])
    })

    it('marks a bill paid when a later bill issued after its due date does not list it as open', () => {
        // fatura 08 (vence 05/09) e a 09 emitida em 10/10 sem débitos em aberto
        const result = decidePaidBills([bill(8), bill(9, { issue: '2026-10-10', overdue: [] })])
        expect(result).toEqual([{ id: 'b8', source: 'next_invoice' }])
    })

    it('keeps it open when the later bill lists it as overdue', () => {
        const result = decidePaidBills([bill(8), bill(9, { issue: '2026-10-10', overdue: ['08/2026'] })])
        expect(result).toEqual([])
    })

    it('ignores later bills issued before the due date or without the overdue list', () => {
        expect(decidePaidBills([bill(8), bill(9, { issue: '2026-09-01', overdue: [] })])).toEqual([])
        expect(decidePaidBills([bill(8), bill(9, { issue: '2026-10-10', overdue: null })])).toEqual([])
    })

    it('never touches bills already paid', () => {
        expect(decidePaidBills([bill(7, { paid: true, paymentStatus: 'paga' })])).toEqual([])
    })
})
