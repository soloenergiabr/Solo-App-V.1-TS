import type { AccountBill } from '@/shared/controle/types'
import { resolveBillStatus } from './bill-status'

/** Economia da fatura: a real (com autoconsumo) quando calculada, senão a compensação. */
export function billSavings(bill: AccountBill): number {
    return Math.max(0, bill.realSavings ?? bill.estimatedSavings ?? 0)
}

export interface BillTotals {
    count: number
    paid: number // R$ das contas (o que se paga à distribuidora)
    savings: number // R$ economizados
    wouldPay: number // sem o solar
    savedPercent: number
    open: { count: number; amount: number; overdue: number }
    energy: { generationKwh: number; selfConsumptionKwh: number; injectedKwh: number; bills: number }
}

export function totals(bills: AccountBill[], now: Date = new Date()): BillTotals {
    const result: BillTotals = {
        count: bills.length,
        paid: 0,
        savings: 0,
        wouldPay: 0,
        savedPercent: 0,
        open: { count: 0, amount: 0, overdue: 0 },
        energy: { generationKwh: 0, selfConsumptionKwh: 0, injectedKwh: 0, bills: 0 },
    }
    for (const bill of bills) {
        const savings = billSavings(bill)
        result.paid += bill.amountDue
        result.savings += savings
        const status = resolveBillStatus(bill, now)
        if (status !== 'paga') {
            result.open.count++
            result.open.amount += bill.amountDue
            if (status === 'vencida') result.open.overdue++
        }
        const balance = bill.energyBalance
        if (balance?.status === 'ok' && balance.generationKwh != null) {
            result.energy.bills++
            result.energy.generationKwh += balance.generationKwh
            result.energy.selfConsumptionKwh += balance.selfConsumptionKwh ?? 0
            result.energy.injectedKwh += balance.injectedKwh ?? 0
        }
    }
    result.wouldPay = result.paid + result.savings
    result.savedPercent = result.wouldPay > 0 ? Math.round((result.savings / result.wouldPay) * 100) : 0
    return result
}

export interface UnitGroup {
    unitId: string
    name: string
    number: string | null
    bills: AccountBill[] // mais recente primeiro
    totals: BillTotals
}

export interface MonthGroup {
    key: string // AAAA-MM
    month: number
    year: number
    bills: AccountBill[]
    totals: BillTotals
}

const byRecent = (a: AccountBill, b: AccountBill) =>
    b.referenceYear - a.referenceYear || b.referenceMonth - a.referenceMonth

export function groupByUnit(bills: AccountBill[], now?: Date): UnitGroup[] {
    const map = new Map<string, AccountBill[]>()
    for (const bill of bills) map.set(bill.consumerUnitId, [...(map.get(bill.consumerUnitId) ?? []), bill])
    return [...map.entries()]
        .map(([unitId, list]) => {
            const sorted = [...list].sort(byRecent)
            return {
                unitId,
                name: sorted[0].consumerUnitName,
                number: sorted[0].consumerUnitNumber ?? null,
                bills: sorted,
                totals: totals(sorted, now),
            }
        })
        // Contas em aberto primeiro, depois quem mais economiza.
        .sort((a, b) => b.totals.open.count - a.totals.open.count || b.totals.savings - a.totals.savings)
}

export function groupByMonth(bills: AccountBill[], now?: Date): MonthGroup[] {
    const map = new Map<string, AccountBill[]>()
    for (const bill of bills) {
        const key = `${bill.referenceYear}-${String(bill.referenceMonth).padStart(2, '0')}`
        map.set(key, [...(map.get(key) ?? []), bill])
    }
    return [...map.entries()]
        .sort(([a], [b]) => (a < b ? 1 : -1))
        .map(([key, list]) => ({
            key,
            year: list[0].referenceYear,
            month: list[0].referenceMonth,
            bills: [...list].sort((a, b) => a.consumerUnitName.localeCompare(b.consumerUnitName)),
            totals: totals(list, now),
        }))
}

export function openBills(bills: AccountBill[], now?: Date): AccountBill[] {
    return bills
        .filter((bill) => resolveBillStatus(bill, now) !== 'paga')
        .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

export function monthLabel(month: number, year?: number, long = false): string {
    const name = long
        ? new Date(2000, month - 1, 1).toLocaleDateString('pt-BR', { month: 'long' })
        : MONTHS[month - 1]
    const label = name.charAt(0).toUpperCase() + name.slice(1)
    return year ? `${label} ${year}` : label
}

/** Nome curto e legível da UC: o endereço da Enel vem em caixa alta e com o número repetido no fim. */
export function prettyUnitName(name: string): string {
    const tokens = name.trim().split(/\s+/).map((t) => t.replace(/\.$/, '')).filter(Boolean).map((t) => (/^\d+$/.test(t) ? String(Number(t)) : t))
    // "RUA X 00519 AP 603 00519" -> o número da casa se repete no fim: remove a repetição.
    const firstNumber = tokens.find((t) => /^\d+$/.test(t))
    if (tokens.length > 2 && firstNumber && tokens[tokens.length - 1] === firstNumber && tokens.indexOf(firstNumber) < tokens.length - 1) {
        tokens.pop()
    }
    const keepUpper = new Set(['AP', 'BL', 'UC', 'CE', 'SN'])
    const lower = new Set(['de', 'da', 'do', 'das', 'dos', 'e'])
    return tokens
        .map((word, i) => {
            if (keepUpper.has(word.toUpperCase()) || word.length === 1) return word.toUpperCase()
            if (word !== word.toUpperCase() || /\d/.test(word)) return word
            const w = word.toLowerCase()
            if (i > 0 && lower.has(w)) return w
            return w.charAt(0).toUpperCase() + w.slice(1)
        })
        .join(' ')
}
