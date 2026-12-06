"use client"

import { useId } from "react"
import {
    Area,
    AreaChart,
    Bar,
    BarChart,
    CartesianGrid,
    Line,
    LineChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts"
import { cn } from "@/lib/utils"

type Row = Record<string, string | number>
type ChartMode = "line" | "area" | "bar"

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
    mode,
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
    /** Escolha explícita do desenho para cada métrica e período. */
    mode?: ChartMode
}) {
    const gradientId = useId()
    const chartMode = mode ?? (bars ? "bar" : "area")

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

    // Os mesmos eixos e tooltip são compartilhados; cada período escolhe sua forma.
    const common = [
        <defs key="defs">
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.6} />
                <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0.05} />
            </linearGradient>
        </defs>,
        <CartesianGrid key="grid" vertical={false} stroke="var(--border)" strokeDasharray="4 6" />,
        <XAxis
            key="x"
            dataKey={xKey}
            stroke="var(--muted-foreground)"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            tickMargin={10}
            interval="preserveStartEnd"
        />,
        <YAxis
            key="y"
            stroke="var(--muted-foreground)"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            width={42}
            tickFormatter={(value: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(value)}
        />,
        <Tooltip
            key="tooltip"
            cursor={{ fill: "var(--muted)", fillOpacity: 0.28 }}
            contentStyle={{
                background: "var(--popover)",
                border: "1px solid var(--border)",
                borderRadius: "0.75rem",
                color: "var(--popover-foreground)",
                boxShadow: "var(--shadow-popover)",
            }}
            labelStyle={{ color: "var(--foreground)", fontWeight: 600, marginBottom: 4 }}
            formatter={(value: number | string) => [
                valueFormatter && typeof value === "number" ? valueFormatter(value) : value,
                valueLabel ?? dataKey,
            ]}
        />,
    ]

    return (
        <div
            data-slot="glow-chart"
            data-testid="glow-chart"
            data-chart-mode={chartMode}
            role="img"
            aria-label={`${chartMode === "line" ? "Curva" : chartMode === "bar" ? "Comparativo em barras" : "Série"} de ${valueLabel ?? dataKey}${unitLabel ? `, ${unitLabel}` : ""}${periodLabel ? `, período: ${periodLabel}` : ""}; ${data.length} pontos`}
            className={cn("flex min-w-0 flex-col rounded-2xl border border-border/80 bg-card p-2 shadow-surface sm:p-3", className)}
            style={{ height }}
        >
            {(showLegend || periodLabel) && (
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2 pb-2 text-xs text-muted-foreground">
                    {showLegend && (
                        <span className="inline-flex items-center gap-2">
                            <span className={cn("h-0.5 w-4 rounded-full bg-chart-1", chartMode === "bar" && "h-2 w-2 rounded-sm")} aria-hidden="true" />
                            {valueLabel ?? dataKey}{unitLabel ? ` (${unitLabel})` : ""}
                        </span>
                    )}
                    <span className="inline-flex items-center gap-3">
                        {chartMode === "line" && <span>{data.length} pontos</span>}
                        {periodLabel && <span>{periodLabel}</span>}
                    </span>
                </div>
            )}
            <div className="min-h-0 min-w-0 flex-1">
                <ResponsiveContainer width="100%" height="100%">
                    {chartMode === "bar" ? (
                        <BarChart data={data} margin={{ top: 4, left: 0, right: 8, bottom: 4 }} barCategoryGap="28%">
                            {common}
                            <Bar dataKey={dataKey} fill="var(--chart-1)" radius={[6, 6, 2, 2]} maxBarSize={36} />
                        </BarChart>
                    ) : chartMode === "line" ? (
                        <LineChart data={data} margin={{ top: 8, left: 0, right: 8, bottom: 4 }}>
                            {common}
                            <Line
                                type="linear"
                                dataKey={dataKey}
                                stroke="var(--chart-1)"
                                strokeWidth={2.5}
                                dot={data.length <= 28 ? { r: 2.5, fill: "var(--chart-1)", stroke: "var(--card)", strokeWidth: 1.5 } : false}
                                activeDot={{ r: 5, fill: "var(--chart-1)", stroke: "var(--background)", strokeWidth: 2 }}
                                connectNulls={false}
                            />
                        </LineChart>
                    ) : (
                        <AreaChart data={data} margin={{ top: 4, left: 0, right: 8, bottom: 4 }}>
                            {common}
                            <Area
                                type="monotone"
                                dataKey={dataKey}
                                stroke="var(--chart-1)"
                                strokeWidth={2.5}
                                fill={`url(#${gradientId})`}
                            />
                        </AreaChart>
                    )}
                </ResponsiveContainer>
            </div>
        </div>
    )
}
