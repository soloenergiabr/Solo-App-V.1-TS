import { cn } from '@/lib/utils'
import { formatBRL, formatKwh } from '@/frontend/telemetry-kit'

export function LifetimeStrip({
    totalGeneratedKwh, totalReturn, monthsActive, co2AvoidedTons, className,
}: {
    totalGeneratedKwh: number | null; totalReturn: number | null; monthsActive: number | null; co2AvoidedTons: number | null; className?: string
}) {
    const items = [
        totalGeneratedKwh != null && totalGeneratedKwh > 0
            ? <div key="energy">{formatKwh(totalGeneratedKwh)} gerados</div>
            : null,
        totalReturn != null && totalReturn > 0
            ? <div key="return">{formatBRL(totalReturn)} de retorno</div>
            : null,
        monthsActive != null && monthsActive > 0
            ? <div key="months">{monthsActive} meses de atividade</div>
            : null,
        co2AvoidedTons != null && co2AvoidedTons > 0
            ? <div key="co2">{co2AvoidedTons.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t de CO₂ evitado</div>
            : null,
    ].filter(Boolean)

    if (items.length === 0) return null

    return (
        <div data-slot="lifetime-strip" className={cn('rounded-xl border border-border/70 bg-muted/25 px-4 py-3', className)}>
            <span className="text-[11px] font-medium tracking-wide text-muted-foreground">ACUMULADO</span>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
                {items}
            </div>
        </div>
    )
}
