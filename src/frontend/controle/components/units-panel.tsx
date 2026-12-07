import { cn } from '@/lib/utils'
import { prettyUnitName } from '@/frontend/economia/lib/group-bills'
import { statusToColor, type TelemetryStatus } from '@/frontend/telemetry-kit/lib/status'

export interface UnitAccount {
    id: string
    name: string
    clientNumber: string | null
    isGenerator: boolean
    status: TelemetryStatus
}

const STATUS_LABEL: Record<TelemetryStatus, string> = {
    ok: 'Em dia',
    warning: 'A pagar',
    critical: 'Vencida',
    unknown: 'Sem fatura',
}

// Ordem de urgência: o que precisa de atenção aparece primeiro.
const STATUS_RANK: Record<TelemetryStatus, number> = { critical: 0, warning: 1, unknown: 2, ok: 3 }

function sortUnits(units: UnitAccount[]): UnitAccount[] {
    return [...units].sort(
        (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || prettyUnitName(a.name).localeCompare(prettyUnitName(b.name), 'pt-BR'),
    )
}

function UnitRow({ unit }: { unit: UnitAccount }) {
    return (
        <li className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-muted/40">
            <div className="flex min-w-0 items-center gap-2.5">
                <span className={cn('size-2 shrink-0 rounded-full bg-current', statusToColor(unit.status))} aria-hidden="true" />
                <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{prettyUnitName(unit.name)}</p>
                    {unit.clientNumber && (
                        <p className="text-[11px] tabular-nums text-muted-foreground">UC {unit.clientNumber}</p>
                    )}
                </div>
            </div>
            <span className="shrink-0 text-xs text-muted-foreground">{STATUS_LABEL[unit.status]}</span>
        </li>
    )
}

function UnitGroup({ title, units }: { title: string; units: UnitAccount[] }) {
    if (units.length === 0) return null
    return (
        <section aria-label={title}>
            <h3 className="px-2 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground">
                {title.toUpperCase()} · {units.length}
            </h3>
            <ul className="space-y-0.5">
                {sortUnits(units).map((unit) => <UnitRow key={unit.id} unit={unit} />)}
            </ul>
        </section>
    )
}

export function UnitsPanel({ accounts }: { accounts: UnitAccount[] }) {
    if (accounts.length === 0) return null

    const attention = accounts.filter((a) => a.status === 'warning' || a.status === 'critical').length
    const generators = accounts.filter((a) => a.isGenerator)
    const consumers = accounts.filter((a) => !a.isGenerator)

    return (
        <div data-slot="units-panel" className="rounded-2xl border bg-card p-4">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-sm font-medium text-foreground">Suas unidades</h2>
                <p className="text-xs text-muted-foreground">
                    {accounts.length} {accounts.length === 1 ? 'unidade' : 'unidades'}
                    {attention > 0 && <span className="text-warning"> · {attention} com fatura em aberto</span>}
                </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
                <UnitGroup title="Geração" units={generators} />
                <UnitGroup title="Consumo" units={consumers} />
            </div>
        </div>
    )
}
