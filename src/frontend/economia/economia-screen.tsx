'use client'

import { useEffect, useMemo, useState } from 'react'
import { useEconomia } from './hooks/use-economia'
import { RateioBar } from './components/rateio-bar'
import { BillingSummary, BillsByMonth, BillsByUnit, OpenBillsList, PeriodFilter } from './components/billing-overview'
import { EnelConnectionCard } from './components/enel-connection-card'
import { monthLabel } from './lib/group-bills'
import { AddBillForm } from './components/add-bill-form'
import { AddGenerationForm } from './components/add-generation-form'
import { AnalyzeBillDialog } from './components/analyze-bill-dialog'
import { PageLayout, PageHeader, PageEmpty } from '@/components/ui/page-layout'
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuthenticatedApi } from '@/frontend/auth/hooks/useAuthenticatedApi'
import type { RateioSlice } from '@/shared/controle/types'

type View = 'uc' | 'mes'

interface EconomiaScreenProps {
    embedded?: boolean
}

export function EconomiaScreen({ embedded = false }: EconomiaScreenProps) {
    const currentYear = new Date().getFullYear()
    const [year, setYear] = useState<number | 'all'>(currentYear)
    const [month, setMonth] = useState<number | null>(null)
    const [view, setView] = useState<View>('uc')

    // Carrega todas as faturas uma vez; ano e mês filtram no próprio app (troca instantânea).
    const { bills: allBills, isLoading, error, refetch } = useEconomia({ year: 'all' })
    const bills = allBills

    const years = useMemo(() => {
        const set = new Set((allBills ?? []).map((b) => b.referenceYear))
        set.add(currentYear)
        return [...set].sort((a, b) => b - a)
    }, [allBills, currentYear])

    // Se o ano atual ainda não tem fatura, abre no ano mais recente que tem.
    useEffect(() => {
        if (!allBills?.length || year === 'all') return
        if (!allBills.some((b) => b.referenceYear === year)) setYear(Math.max(...allBills.map((b) => b.referenceYear)))
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [allBills])

    const yearBills = useMemo(
        () => (allBills ?? []).filter((b) => year === 'all' || b.referenceYear === year),
        [allBills, year],
    )
    const periodBills = useMemo(
        () => (month == null ? yearBills : yearBills.filter((b) => b.referenceMonth === month)),
        [yearBills, month],
    )
    const months = useMemo(() => [...new Set(yearBills.map((b) => b.referenceMonth))].sort((a, b) => a - b), [yearBills])
    const periodLabel = year === 'all' ? 'todo o período' : month != null ? monthLabel(month, year, true) : String(year)

    const api = useAuthenticatedApi()
    const [rateioSlices, setRateioSlices] = useState<RateioSlice[]>([])

    useEffect(() => {
        if (!api.isAuthenticated) return
        api.get('/rateio')
            .then((res) => {
                if (!res.data.success) return
                const allocations = res.data.data as any[]
                const slices: RateioSlice[] = allocations
                    .filter((a: any) => a.isActive && a.enelSyncStatus !== 'draft')
                    .map((a: any) => ({
                        toUnitId: a.toId,
                        toUnitName: a.to?.name ?? a.toId,
                        percentage: Number(a.allocationPercentage),
                    }))
                setRateioSlices(slices)
            })
            .catch(() => {
                // non-critical, silently ignore
            })
    }, [api.isAuthenticated])


    const actions = (
        <div className="flex flex-col items-stretch gap-2 sm:items-end">
            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <div className="grid w-full gap-2 sm:w-auto sm:grid-cols-2">
                    <div className="flex flex-col gap-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Conta de energia</span>
                        <div className="flex flex-wrap gap-2">
                            <AddBillForm onSuccess={refetch} />
                            <AnalyzeBillDialog onSuccess={refetch} />
                        </div>
                    </div>
                    <div className="flex flex-col gap-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Geração</span>
                        <AddGenerationForm onSuccess={refetch} />
                    </div>
                </div>
            </div>
            <p className="max-w-xs text-left text-xs text-muted-foreground sm:text-right">
                Cadastre a conta manualmente, envie o PDF para análise ou registre geração separadamente.
            </p>
        </div>
    )

    const body = (
        <>
            <EnelConnectionCard className="mb-4" />
            {/* Loading state */}
            {isLoading && (
                <div className="space-y-4" aria-label="Carregando faturas">
                    <Skeleton className="h-12 w-full rounded-2xl" />
                    <div className="grid gap-3 sm:grid-cols-2">
                        <Skeleton className="h-28 rounded-2xl" />
                        <Skeleton className="h-28 rounded-2xl" />
                    </div>
                    <Skeleton className="h-44 w-full rounded-2xl" />
                </div>
            )}

            {/* Error state */}
            {!isLoading && error && (
                <Alert variant="destructive">
                    <AlertTitle>Erro ao carregar faturas</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            )}

            {/* Empty state */}
            {!isLoading && !error && bills !== null && bills.length === 0 && (
                <PageEmpty
                    title="Nenhuma conta ainda"
                    description="As faturas do período aparecerão aqui assim que forem registradas."
                />
            )}

            {/* Conteúdo: resumo → em aberto → por UC / por mês → fatura */}
            {!isLoading && !error && bills && bills.length > 0 && (
                <div className="space-y-4">
                    <PeriodFilter
                        year={year}
                        years={years}
                        month={month}
                        months={months}
                        onYear={(y) => { setYear(y); setMonth(null) }}
                        onMonth={setMonth}
                    />

                    <BillingSummary
                        bills={periodBills}
                        allYearBills={yearBills}
                        periodLabel={periodLabel}
                        selectedMonth={month}
                        onSelectMonth={setMonth}
                        onShowOpen={() => document.getElementById('contas-em-aberto')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                    />

                    <OpenBillsList bills={periodBills} onPaid={refetch} />

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                        <h2 className="font-display font-semibold text-foreground">Suas contas</h2>
                        <div className="flex items-center gap-1 rounded-xl border border-border/80 bg-muted/50 p-1 text-sm" role="tablist" aria-label="Agrupar contas">
                            {([['uc', 'Por UC'], ['mes', 'Por mês']] as const).map(([value, label]) => (
                                <button
                                    key={value}
                                    role="tab"
                                    aria-selected={view === value}
                                    onClick={() => setView(value)}
                                    className={
                                        'rounded-md px-3 py-1 transition-colors ' +
                                        (view === value ? 'bg-card font-semibold text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')
                                    }
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {view === 'uc'
                        ? <BillsByUnit key={`${year}-${month}`} bills={periodBills} onPaid={refetch} />
                        : <BillsByMonth key={`${year}-${month}`} bills={periodBills} onPaid={refetch} />}

                    <RateioBar slices={rateioSlices} />
                </div>
            )}
        </>
    )

    if (embedded) {
        return (
            <div className="space-y-4">
                <div className="flex items-center justify-end gap-2">{actions}</div>
                {body}
            </div>
        )
    }

    return (
        <PageLayout header={<PageHeader title="Contas de energia" subtitle="Sua economia, por UC e por mês" actions={actions} />}>
            {body}
        </PageLayout>
    )
}
