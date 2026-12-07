'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, ChevronDown, FileText, Home, Loader2, Sun, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CopyPixButton, formatBRL, formatKwh } from '@/frontend/telemetry-kit'
import { apiErrorMessage, useAuthenticatedApi } from '@/frontend/auth/hooks/useAuthenticatedApi'
import { cn } from '@/lib/utils'
import type { AccountBill } from '@/shared/controle/types'
import { resolveBillStatus, statusToBadge } from '../lib/bill-status'
import {
    billSavings,
    groupByMonth,
    groupByUnit,
    monthLabel,
    openBills,
    prettyUnitName,
    totals,
    type BillTotals,
} from '../lib/group-bills'
import { CostBreakdown } from './cost-breakdown'

const TONE = { success: 'text-success', warning: 'text-warning', destructive: 'text-destructive' } as const
const CHIP = {
    success: 'bg-success/10 text-success',
    warning: 'bg-warning/10 text-warning',
    destructive: 'bg-destructive/10 text-destructive',
} as const

const PAYMENT_SOURCE: Record<string, string> = {
    faturapi_webhook: 'Pagamento confirmado pela Enel',
    faturapi_paid_flag: 'Consta como paga na Enel',
    next_invoice: 'Quitada (não aparece como débito na fatura seguinte)',
    manual: 'Você marcou como paga',
    admin: 'Confirmada pela equipe Solo',
}

const formatDay = (iso: string | null | undefined) =>
    iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '—'

// ─────────────────────────────────────────────────────────────── filtros

export function PeriodFilter({
    year, years, month, months, onYear, onMonth,
}: {
    year: number | 'all'
    years: number[]
    month: number | null
    months: number[]
    onYear: (year: number | 'all') => void
    onMonth: (month: number | null) => void
}) {
    return (
        <div className="flex flex-wrap items-center gap-2" data-testid="period-filter">
            <label className="sr-only" htmlFor="economia-year">Ano</label>
            <select
                id="economia-year"
                value={String(year)}
                onChange={(e) => onYear(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                className="h-9 rounded-xl border bg-card px-3 text-sm font-medium"
            >
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
                <option value="all">Todos os anos</option>
            </select>
            {year !== 'all' && months.length > 1 && (
                <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar por mês">
                    <FilterChip active={month == null} onClick={() => onMonth(null)}>Ano todo</FilterChip>
                    {months.map((m) => (
                        <FilterChip key={m} active={month === m} onClick={() => onMonth(month === m ? null : m)}>
                            {monthLabel(m)}
                        </FilterChip>
                    ))}
                </div>
            )}
        </div>
    )
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            aria-pressed={active}
            onClick={onClick}
            className={cn(
                'h-8 rounded-full border px-3 text-xs font-medium transition-colors',
                active ? 'border-primary bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:text-foreground',
            )}
        >
            {children}
        </button>
    )
}

// ─────────────────────────────────────────────────────────────── resumo (face do card)

export function BillingSummary({
    bills, allYearBills, periodLabel, selectedMonth, onSelectMonth, onShowOpen,
}: {
    bills: AccountBill[]
    allYearBills: AccountBill[]
    periodLabel: string
    selectedMonth: number | null
    onSelectMonth: (month: number | null) => void
    onShowOpen: () => void
}) {
    const t = totals(bills)
    const perMonth = useMemo(() => {
        const map = new Map<number, number>()
        for (const bill of allYearBills) map.set(bill.referenceMonth, (map.get(bill.referenceMonth) ?? 0) + billSavings(bill))
        return map
    }, [allYearBills])
    const maxMonth = Math.max(1, ...perMonth.values())
    const showBars = perMonth.size > 1 && allYearBills.every((b) => b.referenceYear === allYearBills[0]?.referenceYear)

    return (
        <section data-testid="billing-summary" className="overflow-hidden rounded-2xl border bg-card">
            <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[1.3fr_1fr]">
                <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Economia com o solar · {periodLabel}</p>
                    <p className="mt-1 font-display text-4xl font-semibold tracking-tight text-success" data-testid="summary-savings">
                        {formatBRL(t.savings)}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Sem o solar seriam <span className="font-medium text-foreground">{formatBRL(t.wouldPay)}</span>
                        {' · '}você paga <span className="font-medium text-foreground">{formatBRL(t.paid)}</span>
                        {t.savedPercent > 0 && <> · <span className="font-medium text-success">{t.savedPercent}% a menos</span></>}
                    </p>

                    {t.wouldPay > 0 && (
                        <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                            <div className="bg-success" style={{ width: `${(t.savings / t.wouldPay) * 100}%` }} />
                            <div className="bg-foreground/25" style={{ width: `${(t.paid / t.wouldPay) * 100}%` }} />
                        </div>
                    )}

                    <EnergyLine totals={t} />
                </div>

                <div className="flex flex-col gap-3">
                    <button
                        type="button"
                        onClick={onShowOpen}
                        disabled={t.open.count === 0}
                        className={cn(
                            'rounded-xl border p-3 text-left transition-colors',
                            t.open.count === 0 ? 'bg-success/5' : t.open.overdue > 0 ? 'border-destructive/40 bg-destructive/5 hover:bg-destructive/10' : 'bg-warning/5 hover:bg-warning/10',
                        )}
                    >
                        {t.open.count === 0 ? (
                            <span className="flex items-center gap-2 text-sm font-medium text-success">
                                <CheckCircle2 className="size-4" /> Tudo pago neste período
                            </span>
                        ) : (
                            <>
                                <span className="text-xs text-muted-foreground">Em aberto</span>
                                <span className="block font-display text-xl font-semibold text-foreground">{formatBRL(t.open.amount)}</span>
                                <span className={cn('text-xs font-medium', t.open.overdue > 0 ? 'text-destructive' : 'text-warning')}>
                                    {t.open.count} {t.open.count === 1 ? 'conta' : 'contas'}
                                    {t.open.overdue > 0 && ` · ${t.open.overdue} vencida${t.open.overdue > 1 ? 's' : ''}`}
                                </span>
                            </>
                        )}
                    </button>

                    {showBars && (
                        <div>
                            <p className="mb-1 text-xs text-muted-foreground">Economia por mês</p>
                            <div className="flex h-16 items-end gap-1" role="group" aria-label="Economia por mês (toque para filtrar)">
                                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
                                    const value = perMonth.get(m) ?? 0
                                    const active = selectedMonth === m
                                    return (
                                        <button
                                            key={m}
                                            type="button"
                                            disabled={value === 0}
                                            onClick={() => onSelectMonth(active ? null : m)}
                                            aria-label={`${monthLabel(m, undefined, true)}: ${formatBRL(value)}`}
                                            aria-pressed={active}
                                            className="group flex h-full flex-1 flex-col justify-end"
                                        >
                                            <span
                                                className={cn(
                                                    'block w-full rounded-t-sm transition-colors',
                                                    value === 0 ? 'bg-muted' : active ? 'bg-primary' : selectedMonth ? 'bg-success/30 group-hover:bg-success/60' : 'bg-success/70 group-hover:bg-success',
                                                )}
                                                style={{ height: `${Math.max(6, (value / maxMonth) * 100)}%` }}
                                            />
                                        </button>
                                    )
                                })}
                            </div>
                            <div className="mt-1 flex justify-between text-[10px] text-muted-foreground"><span>jan</span><span>jun</span><span>dez</span></div>
                        </div>
                    )}
                </div>
            </div>
        </section>
    )
}

function EnergyLine({ totals: t }: { totals: BillTotals }) {
    if (t.energy.bills === 0) return null
    return (
        <div className="mt-4 grid grid-cols-3 gap-2 text-sm" data-testid="summary-energy">
            <Stat icon={<Sun className="size-3.5" />} label="Gerou" value={formatKwh(t.energy.generationKwh)} />
            <Stat icon={<Home className="size-3.5" />} label="Usou direto" value={formatKwh(t.energy.selfConsumptionKwh)} />
            <Stat icon={<Zap className="size-3.5" />} label="Mandou p/ rede" value={formatKwh(t.energy.injectedKwh)} />
        </div>
    )
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
    return (
        <div className="rounded-xl bg-muted/50 px-3 py-2">
            <span className="flex items-center gap-1 text-[11px] text-muted-foreground">{icon}{label}</span>
            <span className="font-semibold tabular-nums text-foreground">{value}</span>
        </div>
    )
}

// ─────────────────────────────────────────────────────────────── linhas de fatura

function usePayment(onPaid: () => void) {
    const api = useAuthenticatedApi()
    const [pending, setPending] = useState<string | null>(null)
    const [errors, setErrors] = useState<Record<string, string>>({})
    const confirm = async (bill: AccountBill) => {
        setPending(bill.id)
        setErrors((e) => ({ ...e, [bill.id]: '' }))
        try {
            await api.post(`/economia/bills/${bill.id}/confirm-payment`)
            onPaid()
        } catch (err) {
            setErrors((e) => ({ ...e, [bill.id]: apiErrorMessage(err, 'Falha ao confirmar pagamento') }))
        } finally {
            setPending(null)
        }
    }
    return { pending, errors, confirm }
}

type Payment = ReturnType<typeof usePayment>

function StatusChip({ bill }: { bill: AccountBill }) {
    const badge = statusToBadge(resolveBillStatus(bill))
    return <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', CHIP[badge.tone])}>{badge.label}</span>
}

function PayActions({ bill, payment, compact }: { bill: AccountBill; payment: Payment; compact?: boolean }) {
    if (resolveBillStatus(bill) === 'paga') return null
    return (
        <div className="flex flex-wrap items-center gap-2">
            {bill.pixCode && <CopyPixButton code={bill.pixCode} />}
            <Button variant="outline" size="sm" disabled={payment.pending === bill.id} onClick={() => payment.confirm(bill)}>
                {payment.pending === bill.id ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
                {compact ? 'Paguei' : 'Já paguei'}
            </Button>
            {payment.errors[bill.id] && <span className="text-xs text-destructive">{payment.errors[bill.id]}</span>}
        </div>
    )
}

/** Uma fatura: linha compacta que abre o balanço do ciclo e o detalhamento dos custos. */
function BillRow({ bill, label, payment }: { bill: AccountBill; label: React.ReactNode; payment: Payment }) {
    const [open, setOpen] = useState(false)
    const savings = billSavings(bill)
    return (
        <li className="border-t first:border-t-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:px-4">
                <button
                    type="button"
                    onClick={() => setOpen((o) => !o)}
                    aria-expanded={open}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                    <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
                    <span className="min-w-0 truncate text-sm font-medium text-foreground">{label}</span>
                </button>
                <span className="w-24 text-right text-sm font-semibold tabular-nums text-foreground">{formatBRL(bill.amountDue)}</span>
                <span className="hidden w-24 text-right text-xs tabular-nums text-success sm:inline">{savings > 0 ? `−${formatBRL(savings)}` : ''}</span>
                <span className="w-16 text-right"><StatusChip bill={bill} /></span>
            </div>
            {open && (
                <div className="space-y-3 bg-muted/30 px-3 pb-4 pt-2 sm:px-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>
                            Leitura {formatDay(bill.readingPeriodFrom)} → {formatDay(bill.readingPeriodTo)}
                            {bill.dueDate && <> · vence {formatDay(bill.dueDate)}</>}
                            {bill.consumerUnitNumber && <> · UC {bill.consumerUnitNumber}</>}
                        </span>
                        {resolveBillStatus(bill) === 'paga' && bill.paymentSource && (
                            <span className="text-success">{PAYMENT_SOURCE[bill.paymentSource] ?? 'Paga'}</span>
                        )}
                    </div>
                    <EnergyBalancePanel bill={bill} />
                    <CostBreakdown bill={bill} />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <PayActions bill={bill} payment={payment} />
                        <Button asChild variant="ghost" size="sm">
                            <Link href={`/economia/${bill.id}`}><FileText className="size-3.5" /> Fatura completa</Link>
                        </Button>
                    </div>
                </div>
            )}
        </li>
    )
}

export function EnergyBalancePanel({ bill }: { bill: AccountBill }) {
    const b = bill.energyBalance
    if (!b || b.status !== 'ok' || b.generationKwh == null) {
        if (b?.status === 'insufficient_generation_data') {
            return (
                <p className="rounded-xl border border-dashed p-3 text-xs text-muted-foreground">
                    Sem leituras do inversor em dias suficientes deste ciclo ({b.coverageDays} de {b.billingDays}) para calcular o autoconsumo.
                </p>
            )
        }
        if (b?.status === 'inconsistent_injection' && b.generationKwh != null && b.injectedKwh != null) {
            return (
                <p className="rounded-xl border border-dashed p-3 text-xs text-muted-foreground">
                    O inversor registrou {formatKwh(b.generationKwh)} neste ciclo, mas a Enel contabilizou cerca de {formatKwh(b.injectedKwh)} injetados.
                    Com essa diferença não dá para separar o autoconsumo com segurança; a economia mostrada é a da compensação na fatura.
                </p>
            )
        }
        return null
    }
    const self = b.selfConsumptionKwh ?? 0
    const injected = b.injectedKwh ?? 0
    const total = Math.max(b.generationKwh, self + injected, 1)
    return (
        <div className="rounded-xl border bg-card p-3" data-testid="energy-balance">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Sua energia neste ciclo ({b.billingDays} dias)</span>
                <span className="text-xs text-muted-foreground">Gerou <strong className="text-foreground">{formatKwh(b.generationKwh)}</strong></span>
            </div>
            <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <div className="bg-success" style={{ width: `${(self / total) * 100}%` }} />
                <div className="bg-primary" style={{ width: `${(injected / total) * 100}%` }} />
            </div>
            <div className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
                <span><span className="mr-1 inline-block size-2 rounded-full bg-success" />Usou direto: <strong>{formatKwh(self)}</strong>{b.selfConsumptionValue ? <> · {formatBRL(b.selfConsumptionValue)}</> : null}</span>
                <span><span className="mr-1 inline-block size-2 rounded-full bg-primary" />Mandou para a rede: <strong>{formatKwh(injected)}</strong>{b.injectedMethod === 'credits' || b.injectedMethod === 'compensated_only' ? ' (estimado pelos créditos)' : ''}</span>
                {b.realConsumptionKwh != null && <span>Consumo real da casa: <strong>{formatKwh(b.realConsumptionKwh)}</strong></span>}
                <span>Economia real: <strong className="text-success">{formatBRL(b.realSavings)}</strong></span>
            </div>
        </div>
    )
}

// ─────────────────────────────────────────────────────────────── em aberto

export function OpenBillsList({ bills, onPaid }: { bills: AccountBill[]; onPaid: () => void }) {
    const payment = usePayment(onPaid)
    const [showAll, setShowAll] = useState(false)
    const open = openBills(bills)
    if (open.length === 0) return null
    const visible = showAll ? open : open.slice(0, 3)
    return (
        <section id="contas-em-aberto" data-testid="open-bills" className="rounded-2xl border bg-card">
            <header className="flex items-center justify-between px-4 pt-4">
                <h2 className="font-display font-semibold text-foreground">Para pagar</h2>
                <span className="text-xs text-muted-foreground">{open.length} {open.length === 1 ? 'conta' : 'contas'}</span>
            </header>
            <ul className="mt-2">
                {visible.map((bill) => {
                    const status = resolveBillStatus(bill)
                    return (
                        <li key={bill.id} className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
                            <div className="min-w-0">
                                <div className="truncate text-sm font-medium text-foreground">{prettyUnitName(bill.consumerUnitName)}</div>
                                <div className="text-xs text-muted-foreground">
                                    {monthLabel(bill.referenceMonth, bill.referenceYear)} ·{' '}
                                    <span className={TONE[statusToBadge(status).tone]}>
                                        {status === 'vencida' ? 'venceu' : 'vence'} {formatDay(bill.dueDate)}
                                    </span>
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-3">
                                <span className="font-display text-lg font-semibold tabular-nums">{formatBRL(bill.amountDue)}</span>
                                <PayActions bill={bill} payment={payment} compact />
                            </div>
                        </li>
                    )
                })}
            </ul>
            {open.length > 3 && (
                <button type="button" onClick={() => setShowAll((s) => !s)} className="w-full border-t px-4 py-2.5 text-sm font-medium text-primary hover:bg-muted/40">
                    {showAll ? 'Mostrar menos' : `Ver todas as ${open.length} contas em aberto`}
                </button>
            )}
        </section>
    )
}

// ─────────────────────────────────────────────────────────────── por UC / por mês

function GroupHeader({ title, subtitle, t, open, onToggle }: {
    title: React.ReactNode; subtitle: React.ReactNode; t: BillTotals; open: boolean; onToggle: () => void
}) {
    return (
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 p-4 text-left hover:bg-muted/30">
            <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
            <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-foreground">{title}</span>
                <span className="block text-xs text-muted-foreground">{subtitle}</span>
            </span>
            <span className="text-right">
                <span className="block text-xs text-muted-foreground">economia</span>
                <span className="font-semibold tabular-nums text-success">{formatBRL(t.savings)}</span>
            </span>
            <span className="w-28 text-right">
                {t.open.count > 0 ? (
                    <>
                        <span className={cn('block text-xs', t.open.overdue > 0 ? 'text-destructive' : 'text-warning')}>{t.open.count} em aberto</span>
                        <span className="font-semibold tabular-nums">{formatBRL(t.open.amount)}</span>
                    </>
                ) : (
                    <span className="text-xs font-medium text-success">tudo pago</span>
                )}
            </span>
        </button>
    )
}

export function BillsByUnit({ bills, onPaid }: { bills: AccountBill[]; onPaid: () => void }) {
    const groups = groupByUnit(bills)
    const payment = usePayment(onPaid)
    const [openId, setOpenId] = useState<string | null>(groups.length === 1 ? groups[0].unitId : null)
    return (
        <div className="space-y-2" data-testid="bills-by-unit">
            {groups.map((group) => (
                <section key={group.unitId} className="overflow-hidden rounded-2xl border bg-card">
                    <GroupHeader
                        title={prettyUnitName(group.name)}
                        subtitle={<>{group.number ? `UC ${group.number} · ` : ''}{group.bills.length} {group.bills.length === 1 ? 'fatura' : 'faturas'} · pagou {formatBRL(group.totals.paid)}</>}
                        t={group.totals}
                        open={openId === group.unitId}
                        onToggle={() => setOpenId((id) => (id === group.unitId ? null : group.unitId))}
                    />
                    {openId === group.unitId && (
                        <ul className="border-t">
                            {group.bills.map((bill) => (
                                <BillRow key={bill.id} bill={bill} payment={payment} label={monthLabel(bill.referenceMonth, bill.referenceYear, true)} />
                            ))}
                        </ul>
                    )}
                </section>
            ))}
        </div>
    )
}

export function BillsByMonth({ bills, onPaid }: { bills: AccountBill[]; onPaid: () => void }) {
    const groups = groupByMonth(bills)
    const payment = usePayment(onPaid)
    const [openKey, setOpenKey] = useState<string | null>(groups[0]?.key ?? null)
    return (
        <div className="space-y-2" data-testid="bills-by-month">
            {groups.map((group) => (
                <section key={group.key} className="overflow-hidden rounded-2xl border bg-card">
                    <GroupHeader
                        title={monthLabel(group.month, group.year, true)}
                        subtitle={<>{group.bills.length} {group.bills.length === 1 ? 'conta' : 'contas'} · pagou {formatBRL(group.totals.paid)}</>}
                        t={group.totals}
                        open={openKey === group.key}
                        onToggle={() => setOpenKey((k) => (k === group.key ? null : group.key))}
                    />
                    {openKey === group.key && (
                        <ul className="border-t">
                            {group.bills.map((bill) => (
                                <BillRow key={bill.id} bill={bill} payment={payment} label={prettyUnitName(bill.consumerUnitName)} />
                            ))}
                        </ul>
                    )}
                </section>
            ))}
        </div>
    )
}
