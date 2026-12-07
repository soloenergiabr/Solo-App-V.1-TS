'use client';

import { useId, useMemo } from 'react';
import {
    Area,
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    ComposedChart,
    Line,
    ReferenceDot,
    ReferenceLine,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { formatKw, formatKwh } from '@/frontend/telemetry-kit';
import { chartLabel, type DashboardFilters } from '@/frontend/generation/hooks/use-generation-dashboard';
import { cn } from '@/lib/utils';

type PeriodType = NonNullable<DashboardFilters['generationUnitType']>;

export type GenerationPoint = { timestamp: string; energy: number; power: number };

export interface GenerationChartProps {
    points: GenerationPoint[];
    periodType: PeriodType;
    /** Dia exibido no modo "hoje" (para o eixo do nascer ao pôr do sol). */
    day?: Date;
    periodLabel?: string;
    height?: number;
    className?: string;
}

const HOUR = 3_600_000;
const number1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

const tooltipBox = 'rounded-xl border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg';

/**
 * Gráfico de geração.
 * - "Hoje" (real_time): curva de potência (kW) no eixo do tempo real, do amanhecer ao anoitecer,
 *   com a energia acumulada do dia (kWh) no eixo da direita, marcação do pico e do "agora".
 * - Demais períodos: barras de energia com destaque do melhor período e linha da média.
 */
export function GenerationChart(props: GenerationChartProps) {
    if (props.points.length === 0) {
        return (
            <div
                className={cn('flex flex-col items-center justify-center gap-1 rounded-2xl border border-dashed bg-card text-sm text-muted-foreground', props.className)}
                style={{ height: props.height ?? 320 }}
                data-testid="generation-chart-empty"
            >
                <span className="font-medium text-foreground">Sem leituras neste período</span>
                <span>Os dados aparecem aqui assim que o inversor sincronizar.</span>
            </div>
        );
    }
    return props.periodType === 'real_time' ? <PowerCurve {...props} /> : <EnergyBars {...props} />;
}

function PowerCurve({ points, day, height = 340, className, periodLabel }: GenerationChartProps) {
    const gid = useId().replace(/:/g, '');
    const data = useMemo(
        () => points
            .map((p) => ({ t: new Date(p.timestamp).getTime(), power: Math.max(0, p.power), energy: Math.max(0, p.energy) }))
            .sort((a, b) => a.t - b.t),
        [points],
    );

    // Eixo fixo 05h–19h do dia (amplia se houver leitura fora dessa janela).
    const base = day ?? new Date(data[data.length - 1].t);
    const start = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 5).getTime();
    const end = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 19).getTime();
    const domainStart = Math.min(start, data[0].t);
    const domainEnd = Math.max(end, data[data.length - 1].t);
    const ticks: number[] = [];
    for (let t = Math.ceil(domainStart / (2 * HOUR)) * 2 * HOUR; t <= domainEnd; t += 2 * HOUR) ticks.push(t);
    // ticks em horas pares locais
    const localTicks = Array.from({ length: 8 }, (_, i) => new Date(base.getFullYear(), base.getMonth(), base.getDate(), 5 + i * 2).getTime())
        .filter((t) => t >= domainStart && t <= domainEnd);

    const peak = data.reduce((max, p) => (p.power > max.power ? p : max), data[0]);
    const now = Date.now();
    const showNow = now >= domainStart && now <= domainEnd;
    const totalEnergy = data.reduce((max, p) => Math.max(max, p.energy), 0);
    const hasEnergyLine = data.some((p) => p.energy > 0);

    return (
        <div
            className={cn('flex min-w-0 flex-col rounded-2xl border border-border/80 bg-card p-3 shadow-surface sm:p-4', className)}
            style={{ height }}
            data-testid="generation-chart"
            data-chart-mode="curve"
            role="img"
            aria-label={`Curva de potência do dia${periodLabel ? `, ${periodLabel}` : ''}; ${data.length} leituras; pico de ${formatKw(peak.power)} às ${timeFmt.format(peak.t)}`}
        >
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-5 gap-y-1 pb-2 text-xs text-muted-foreground">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="inline-flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-sm bg-chart-1" aria-hidden="true" />
                        Potência (kW)
                    </span>
                    {hasEnergyLine && (
                        <span className="inline-flex items-center gap-2">
                            <span className="h-0 w-4 border-t-2 border-dashed border-foreground/60" aria-hidden="true" />
                            Energia acumulada (kWh)
                        </span>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {peak.power > 0 && <span>Pico <strong className="font-semibold text-foreground">{formatKw(peak.power)}</strong> às {timeFmt.format(peak.t)}</span>}
                    {totalEnergy > 0 && <span>Dia <strong className="font-semibold text-foreground">{formatKwh(totalEnergy)}</strong></span>}
                    <span>{data.length} leituras</span>
                </div>
            </div>
            <div className="min-h-0 min-w-0 flex-1">
                <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={data} margin={{ top: 16, left: 0, right: hasEnergyLine ? 4 : 12, bottom: 0 }}>
                        <defs>
                            <linearGradient id={`${gid}-power`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.55} />
                                <stop offset="70%" stopColor="var(--chart-1)" stopOpacity={0.12} />
                                <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                            </linearGradient>
                        </defs>
                        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 6" />
                        <XAxis
                            dataKey="t"
                            type="number"
                            scale="time"
                            domain={[domainStart, domainEnd]}
                            ticks={localTicks.length ? localTicks : ticks}
                            tickFormatter={(t: number) => timeFmt.format(t)}
                            stroke="var(--muted-foreground)"
                            fontSize={11}
                            tickLine={false}
                            axisLine={false}
                            tickMargin={8}
                        />
                        <YAxis
                            yAxisId="kw"
                            stroke="var(--muted-foreground)"
                            fontSize={11}
                            tickLine={false}
                            axisLine={false}
                            width={40}
                            tickFormatter={(v: number) => number1.format(v)}
                            domain={[0, (max: number) => Math.max(0.5, Math.ceil(max * 1.15 * 10) / 10)]}
                        />
                        {hasEnergyLine && (
                            <YAxis
                                yAxisId="kwh"
                                orientation="right"
                                stroke="var(--muted-foreground)"
                                fontSize={11}
                                tickLine={false}
                                axisLine={false}
                                width={40}
                                tickFormatter={(v: number) => number1.format(v)}
                            />
                        )}
                        <Tooltip
                            cursor={{ stroke: 'var(--muted-foreground)', strokeDasharray: '3 3' }}
                            content={({ active, payload }) => {
                                if (!active || !payload?.length) return null;
                                const p = payload[0].payload as { t: number; power: number; energy: number };
                                return (
                                    <div className={tooltipBox}>
                                        <p className="mb-1 font-semibold text-foreground">{timeFmt.format(p.t)}</p>
                                        <p><span className="text-muted-foreground">Potência</span> <strong className="tabular-nums">{formatKw(p.power)}</strong></p>
                                        {p.energy > 0 && <p><span className="text-muted-foreground">Acumulado</span> <strong className="tabular-nums">{formatKwh(p.energy)}</strong></p>}
                                    </div>
                                );
                            }}
                        />
                        <Area
                            yAxisId="kw"
                            type="monotone"
                            dataKey="power"
                            stroke="var(--chart-1)"
                            strokeWidth={2.5}
                            fill={`url(#${gid}-power)`}
                            dot={data.length <= 12 ? { r: 3, fill: 'var(--chart-1)', stroke: 'var(--card)', strokeWidth: 1.5 } : false}
                            activeDot={{ r: 5, fill: 'var(--chart-1)', stroke: 'var(--background)', strokeWidth: 2 }}
                            isAnimationActive
                            animationDuration={900}
                        />
                        {hasEnergyLine && (
                            <Line
                                yAxisId="kwh"
                                type="monotone"
                                dataKey="energy"
                                stroke="var(--foreground)"
                                strokeOpacity={0.55}
                                strokeWidth={1.5}
                                strokeDasharray="5 4"
                                dot={false}
                                activeDot={{ r: 3.5 }}
                            />
                        )}
                        {showNow && (
                            <ReferenceLine
                                yAxisId="kw"
                                x={now}
                                stroke="var(--muted-foreground)"
                                strokeDasharray="2 4"
                                label={{ value: 'agora', position: 'insideTopRight', fill: 'var(--muted-foreground)', fontSize: 11 }}
                            />
                        )}
                        {peak.power > 0 && (
                            <ReferenceDot
                                yAxisId="kw"
                                x={peak.t}
                                y={peak.power}
                                r={5}
                                fill="var(--chart-1)"
                                stroke="var(--card)"
                                strokeWidth={2}
                                label={{ value: `pico ${formatKw(peak.power)}`, position: 'top', fill: 'var(--foreground)', fontSize: 11, fontWeight: 600 }}
                            />
                        )}
                    </ComposedChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}

function EnergyBars({ points, periodType, height = 320, className, periodLabel }: GenerationChartProps) {
    const gid = useId().replace(/:/g, '');
    const data = useMemo(
        () => points.map((p) => ({ label: chartLabel(p.timestamp, periodType), timestamp: p.timestamp, energy: Math.max(0, p.energy) })),
        [points, periodType],
    );
    const withEnergy = data.filter((d) => d.energy > 0);
    const average = withEnergy.length ? withEnergy.reduce((s, d) => s + d.energy, 0) / withEnergy.length : 0;
    const best = data.reduce((max, d) => (d.energy > max.energy ? d : max), data[0]);
    const total = data.reduce((s, d) => s + d.energy, 0);
    const unitName = periodType === 'year' ? 'ano' : periodType === 'month' ? 'mês' : 'dia';

    return (
        <div
            className={cn('flex min-w-0 flex-col rounded-2xl border border-border/80 bg-card p-3 shadow-surface sm:p-4', className)}
            style={{ height }}
            data-testid="generation-chart"
            data-chart-mode="bars"
            role="img"
            aria-label={`Energia gerada por ${unitName}${periodLabel ? `, ${periodLabel}` : ''}; total ${formatKwh(total)}; melhor ${unitName}: ${best.label} com ${formatKwh(best.energy)}`}
        >
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-5 gap-y-1 pb-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-sm bg-chart-1" aria-hidden="true" />
                    Energia por {unitName} (kWh)
                </span>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span>Total <strong className="font-semibold text-foreground">{formatKwh(total)}</strong></span>
                    {average > 0 && <span className="inline-flex items-center gap-1.5"><span className="h-0 w-3 border-t-2 border-dashed border-foreground/50" aria-hidden="true" />Média <strong className="font-semibold text-foreground">{formatKwh(average)}</strong></span>}
                    {best.energy > 0 && <span>Melhor {unitName} <strong className="font-semibold text-foreground">{best.label}</strong></span>}
                </div>
            </div>
            <div className="min-h-0 min-w-0 flex-1">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data} margin={{ top: 18, left: 0, right: 8, bottom: 0 }} barCategoryGap="22%">
                        <defs>
                            <linearGradient id={`${gid}-bar`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.95} />
                                <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.45} />
                            </linearGradient>
                            <linearGradient id={`${gid}-best`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#FFB15C" />
                                <stop offset="100%" stopColor="var(--chart-1)" />
                            </linearGradient>
                        </defs>
                        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 6" />
                        <XAxis dataKey="label" stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} tickMargin={8} interval="preserveStartEnd" minTickGap={8} />
                        <YAxis stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} width={44} tickFormatter={(v: number) => number1.format(v)} />
                        <Tooltip
                            cursor={{ fill: 'var(--muted)', fillOpacity: 0.3 }}
                            content={({ active, payload }) => {
                                if (!active || !payload?.length) return null;
                                const d = payload[0].payload as { label: string; energy: number };
                                const vsAvg = average > 0 ? Math.round(((d.energy - average) / average) * 100) : null;
                                return (
                                    <div className={tooltipBox}>
                                        <p className="mb-1 font-semibold text-foreground">{d.label}</p>
                                        <p><span className="text-muted-foreground">Energia</span> <strong className="tabular-nums">{formatKwh(d.energy)}</strong></p>
                                        {vsAvg != null && d.energy > 0 && (
                                            <p className={vsAvg >= 0 ? 'text-emerald-500' : 'text-muted-foreground'}>
                                                {vsAvg >= 0 ? '+' : ''}{vsAvg}% vs. média
                                            </p>
                                        )}
                                    </div>
                                );
                            }}
                        />
                        {average > 0 && (
                            <ReferenceLine
                                y={average}
                                stroke="var(--foreground)"
                                strokeOpacity={0.45}
                                strokeDasharray="4 4"
                            />
                        )}
                        <Bar dataKey="energy" radius={[6, 6, 2, 2]} maxBarSize={44} animationDuration={700}>
                            {data.map((d, i) => (
                                <Cell key={i} fill={d === best && d.energy > 0 ? `url(#${gid}-best)` : `url(#${gid}-bar)`} />
                            ))}
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}
