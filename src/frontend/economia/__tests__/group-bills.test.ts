import { describe, expect, it } from 'vitest'
import type { AccountBill } from '@/shared/controle/types'
import { billSavings, groupByMonth, groupByUnit, openBills, prettyUnitName, totals } from '../lib/group-bills'

const now = new Date(2026, 11, 7)
const bill = (id: string, unit: string, month: number, opts: Partial<AccountBill> = {}): AccountBill => ({
    id, consumerUnitId: unit, consumerUnitName: unit.toUpperCase(), distributor: 'Enel CE', accountNumber: null,
    referenceMonth: month, referenceYear: 2026, amountDue: 100, dueDate: `2026-${String(month + 1).padStart(2, '0')}-10`,
    paidAt: null, paymentStatus: 'a_pagar', pixCode: null, barcode: null, billFileUrl: null, estimatedSavings: 50,
    titularName: null, payerName: null, aiAnalysis: null, ...opts,
})

describe('group-bills', () => {
    const bills = [
        bill('a10', 'casa', 10, { paymentStatus: 'paga' }),
        bill('a11', 'casa', 11, { dueDate: '2026-12-20' }),
        bill('b10', 'apto', 10, { realSavings: 80 }),
    ]

    it('prefers the real savings and totals open/overdue bills', () => {
        expect(billSavings(bills[2])).toBe(80)
        const t = totals(bills, now)
        expect(t.paid).toBe(300)
        expect(t.savings).toBe(180)
        expect(t.wouldPay).toBe(480)
        expect(t.open).toEqual({ count: 2, amount: 200, overdue: 1 })
    })

    it('groups by unit (open first) and by month (recent first)', () => {
        const units = groupByUnit(bills, now)
        expect(units.map((u) => u.unitId)).toEqual(['casa', 'apto'])
        expect(units[0].bills.map((b) => b.id)).toEqual(['a11', 'a10'])
        expect(groupByMonth(bills, now).map((m) => m.key)).toEqual(['2026-11', '2026-10'])
    })

    it('lists open bills by due date', () => {
        expect(openBills(bills, now).map((b) => b.id)).toEqual(['b10', 'a11'])
    })

    it('makes Enel addresses readable', () => {
        expect(prettyUnitName('Rua DOR PARENTE 00521 00521')).toBe('Rua Dor Parente 521')
        expect(prettyUnitName('Avenida ZEZE DIOGO 06280 AP 702 TORRE 01 SUL 06280.')).toBe('Avenida Zeze Diogo 6280 AP 702 Torre 1 Sul')
        expect(prettyUnitName('RUA MAL DEODORO 00519 AP 603 BL A 04 00519.')).toBe('Rua Mal Deodoro 519 AP 603 BL A 4')
    })
})
