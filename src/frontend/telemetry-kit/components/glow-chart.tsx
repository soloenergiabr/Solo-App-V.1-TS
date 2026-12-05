"use client"

import { useId } from "react"
import {
    Area,
    AreaChart,
    Bar,
    BarChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts"
import { cn } from "@/lib/utils"

type Row = Record<string, string | number>

export function GlowChart({
    data,
    dataKey,
    xKey,
    height = 300,
    className,
    valueFormatter,
    valueLabel,
    bars = false,
    periodLabel,
    unitLabel,
    showLegend = false,
}: {
    data: Row[]
    dataKey: string
    xKey: string
    height?: number
    className?: string
    valueFormatter?: (value: number) => string
    valueLabel?: string
    periodLabel?: string
    unitLabel?: string
    showLegend?: boolean
    /** Barras em vez de área (poucos pontos discretos, ex.: 7 dias da semana). */
    bars?: boolean
}) {
    const gradientId = useId()

    if (data.length === 0) {
        return (
            <div
                data-slot="glow-chart"
                className={cn(
                    "flex items-center justify-center rounded-2xl border bg-card text-sm text-muted-foreground",
                    className,
                )}
                style={{ height }}
            >
                Sem dados no período
            </div>
        )
    }

    // Eixos, gradiente e tooltip iguais nos dois tipos (array: o Recharts lê os filhos diretos).
    const common = [
        <defs key="defs">
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.6} />
                <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0.05} />
            </linearGradient>
        </defs>,
        <XAxis key="x" dataKey={xKey} stroke="var(--muted-foreground)" fontSize={12} tickLine={false} axisLine={false} />,
        <YAxis key="y" stroke="var(--muted-foreground)" fontSize={12} tickLine={false} axisLine={false} width={36} />,
        <Tooltip
            key="tooltip"
            contentStyle={{
                background: "var(--card)",
                border: "1px solid var(--border)",
                borderRadius: "0.75rem",
                color: "var(--foreground)",
            }}
            formatter={(value: number) => [
                valueFormatter ? valueFormatter(value) : value,
                valueLabel ?? dataKey,
            ]}
        />,
    ]

    return (
        <div
            data-slot="glow-chart"
            data-testid="glow-chart"
            role="img"
            aria-label={`${valueLabel ?? dataKey}${unitLabel ? `, ${unitLabel}` : ""}${periodLabel ? `, período: ${periodLabel}` : ""}`}
            className={cn("flex min-w-0 flex-col rounded-2xl border bg-card p-2", className)}
            style={{ height }}
        >
            {(showLegend || periodLabel) && (
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2 pb-1 text-xs text-muted-foreground">
                    {showLegend && (
                        <span className="inline-flex items-center gap-2">
                            <span className="size-2 rounded-full bg-chart-1" aria-hidden="true" />
                            {valueLabel ?? dataKey}{unitLabel ? ` (${unitLabel})` : ""}
                        </span>
                    )}
                    {periodLabel && <span>Período: {periodLabel}</span>}
                </div>
            )}
            <div className="min-h-0 min-w-0 flex-1">
                <ResponsiveContainer width="100%" height="100%">
                    {bars ? (
                        <BarChart data={data} margin={{ left: 0, right: 8, bottom: 4 }}>
                            {common}
                            <Bar dataKey={dataKey} fill={`url(#${gradientId})`} stroke="var(--chart-1)" radius={[6, 6, 0, 0]} />
                        </BarChart>
                    ) : (
                        <AreaChart data={data} margin={{ left: 0, right: 8, bottom: 4 }}>
                            {common}
                            <Area
                                type="monotone"
                                dataKey={dataKey}
                                stroke="var(--chart-1)"
                                strokeWidth={2}
                                fill={`url(#${gradientId})`}
                            />
                        </AreaChart>
                    )}
                </ResponsiveContainer>
            </div>
        </div>
    )
}
