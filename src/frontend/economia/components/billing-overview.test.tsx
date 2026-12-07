// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { AccountBill } from '@/shared/controle/types'

const post = vi.fn().mockResolvedValue({ data: { success: true } })
vi.mock('@/frontend/auth/hooks/useAuthenticatedApi', () => ({
    useAuthenticatedApi: () => ({ post, isAuthenticated: true }),
    apiErrorMessage: (_e: unknown, fallback: string) => fallback,
}))

const { BillingSummary, BillsByUnit, OpenBillsList } = await import('./billing-overview')

const bill = (id: string, unit: string, month: number, opts: Partial<AccountBill> = {}): AccountBill => ({
    id, consumerUnitId: unit, consumerUnitName: `Rua ${unit.toUpperCase()} 00100 00100`, distributor: 'Enel CE', accountNumber: null,
    referenceMonth: month, referenceYear: 2026, amountDue: 100, dueDate: '2026-12-20', paidAt: null,
    paymentStatus: 'a_pagar', pixCode: null, barcode: null, billFileUrl: null, estimatedSavings: 50,
    titularName: null, payerName: null, aiAnalysis: null, ...opts,
})

const bills = [
    bill('a10', 'casa', 10, { paymentStatus: 'paga', paymentSource: 'next_invoice' }),
    bill('a11', 'casa', 11, {
        realSavings: 120,
        energyBalance: {
            status: 'ok', generationKwh: 600, coverageDays: 30, billingDays: 30, injectedKwh: 400, injectedMethod: 'credits',
            selfConsumptionKwh: 200, realConsumptionKwh: 450, effectiveTariff: 0.78, selfConsumptionValue: 156,
            compensationValue: 70, realSavings: 226,
        },
    }),
    bill('b11', 'apto', 11),
]

describe('BillingSummary', () => {
    it('leads with the consolidated savings, what was paid and what is open', () => {
        const onShowOpen = vi.fn()
        render(<BillingSummary bills={bills} allYearBills={bills} periodLabel="2026" selectedMonth={null} onSelectMonth={vi.fn()} onShowOpen={onShowOpen} />)
        expect(screen.getByTestId('summary-savings')).toHaveTextContent('R$ 220')
        expect(screen.getByText('R$ 520')).toBeInTheDocument() // sem solar
        expect(screen.getByText('2 contas')).toBeInTheDocument()
        expect(screen.getByTestId('summary-energy')).toHaveTextContent('600')
        fireEvent.click(screen.getByText('Em aberto'))
        expect(onShowOpen).toHaveBeenCalled()
    })

    it('filters by month from the monthly bars', () => {
        const onSelectMonth = vi.fn()
        render(<BillingSummary bills={bills} allYearBills={bills} periodLabel="2026" selectedMonth={null} onSelectMonth={onSelectMonth} onShowOpen={vi.fn()} />)
        fireEvent.click(screen.getByRole('button', { name: /novembro/i }))
        expect(onSelectMonth).toHaveBeenCalledWith(11)
    })
})

describe('progressive disclosure', () => {
    it('shows only unpaid bills in "Para pagar" and confirms a payment', async () => {
        const onPaid = vi.fn()
        render(<OpenBillsList bills={bills} onPaid={onPaid} />)
        const list = screen.getByTestId('open-bills')
        expect(within(list).getAllByRole('listitem')).toHaveLength(2)
        fireEvent.click(within(list).getAllByRole('button', { name: /paguei/i })[0])
        await vi.waitFor(() => expect(onPaid).toHaveBeenCalled())
        expect(post).toHaveBeenCalledWith(expect.stringMatching(/confirm-payment$/))
    })

    it('groups by UC and opens a bill to show its energy balance', () => {
        render(<BillsByUnit bills={bills} onPaid={vi.fn()} />)
        const casa = screen.getByRole('button', { name: /Rua Casa 100/ })
        expect(screen.queryByText(/Novembro 2026/)).not.toBeInTheDocument()
        fireEvent.click(casa)
        fireEvent.click(screen.getByRole('button', { name: /Novembro 2026/ }))
        expect(screen.getByTestId('energy-balance')).toHaveTextContent('Usou direto')
        expect(screen.getByTestId('energy-balance')).toHaveTextContent('estimado pelos créditos')
        fireEvent.click(screen.getByRole('button', { name: /Outubro 2026/ }))
        expect(screen.getByText(/Quitada/)).toBeInTheDocument()
    })
})
