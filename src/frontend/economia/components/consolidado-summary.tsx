import { cn } from '@/lib/utils'
import { formatBRL, formatKwh, formatPercent } from '@/frontend/telemetry-kit'
import type { EconomyConsolidated } from '@/shared/controle/types'

export function ConsolidadoSummary({ data, className }: { data: EconomyConsolidated; className?: string }) {
    const hasValues = [data.wouldPay, data.actuallyPay, data.savedAmount, data.creditsKwh].some((value) => value > 0)

    if (!hasValues) {
        return (
            <div data-slot="consolidado-summary" className={cn('rounded-xl border border-border/70 bg-muted/20 p-4 text-sm text-muted-foreground', className)}>
                Ainda não há valores consolidados para este período.
            </div>
        )
    }

    return (
        <div data-slot="consolidado-summary" className={cn('rounded-2xl border bg-card p-4', className)}>
            <div className="flex flex-wrap items-baseline gap-2 text-sm text-muted-foreground">
                {data.wouldPay > 0 && <span>Você pagaria <span className="font-medium text-foreground">{formatBRL(data.wouldPay)}</span></span>}
                {data.wouldPay > 0 && data.actuallyPay > 0 && <span className="text-muted-foreground/50">→</span>}
                {data.actuallyPay > 0 && (
                    <span>
                        Você paga{' '}
                        <span className="font-display text-2xl font-semibold text-foreground">
                            {formatBRL(data.actuallyPay)}
                        </span>
                    </span>
                )}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {data.savedAmount > 0 && <span>
                    Economia{' '}
                    <span className="font-medium text-success">
                        {formatBRL(data.savedAmount)} ({formatPercent(data.savedPercent)})
                    </span>
                </span>}
                {data.creditsKwh > 0 && <span>
                    Créditos{' '}
                    <span className="font-medium text-foreground">+{formatKwh(data.creditsKwh)}</span>
                </span>}
            </div>
        </div>
    )
}
