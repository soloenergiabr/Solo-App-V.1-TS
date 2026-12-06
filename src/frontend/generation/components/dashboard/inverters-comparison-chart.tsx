'use client';

import {
    Bar,
    BarChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { DashboardAnalytics } from "../../hooks/use-generation-dashboard";

interface InvertersComparisonChartProps {
    analytics: DashboardAnalytics;
}

const numberFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat('pt-BR');

function getPeriodLabel(analytics: DashboardAnalytics) {
    const { generationUnitType, startDate, endDate } = analytics.filters;
    if (generationUnitType === 'real_time') return 'Hoje · acompanhamento em tempo real';
    if (startDate && endDate) {
        const start = dateFormat.format(new Date(startDate));
        const end = dateFormat.format(new Date(endDate));
        return start === end ? start : `${start} a ${end}`;
    }
    if (generationUnitType === 'year') return 'Todo o histórico disponível';
    return 'Período selecionado';
}

export function InvertersComparisonChart({ analytics }: InvertersComparisonChartProps) {
    const chartData = analytics.byInverter.map((inverter) => ({
        name: inverter.inverterName,
        energia: inverter.totalEnergy,
        potenciaPico: inverter.peakPower,
        potenciaMedia: inverter.averagePower,
    }));
    const chartHeight = Math.max(176, chartData.length * 48 + 48);

    return (
        <section className="col-span-full rounded-2xl border border-border bg-card p-4 shadow-surface sm:p-6" aria-labelledby="inverter-comparison-title">
            <header className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h2 id="inverter-comparison-title" className="font-display text-lg font-semibold text-foreground">
                        Comparação entre inversores
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Geração e potência de cada equipamento, em escalas separadas.
                    </p>
                </div>
                <p className="mt-2 text-xs font-medium text-muted-foreground sm:mt-0 sm:text-right" aria-label={`Período: ${getPeriodLabel(analytics)}`}>
                    Período: <span className="text-foreground">{getPeriodLabel(analytics)}</span>
                </p>
            </header>

            {chartData.length === 0 ? (
                <div className="flex min-h-52 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/40 px-5 text-center">
                    <span className="mb-3 h-1 w-10 rounded-full bg-chart-1" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-foreground">Ainda não há dados para comparar</h3>
                    <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                        Assim que seus inversores enviarem leituras no período, a geração e a potência aparecerão aqui.
                    </p>
                </div>
            ) : (
                <div className="space-y-6">
                    <section aria-labelledby="inverter-energy-title">
                        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                            <h3 id="inverter-energy-title" className="text-sm font-semibold text-foreground">Energia gerada</h3>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                                <span className="inline-flex items-center gap-2">
                                    <span className="size-2.5 rounded-sm bg-chart-1" aria-hidden="true" />
                                    Energia gerada (kWh)
                                </span>
                                <span>Quilowatt-hora</span>
                            </div>
                        </div>
                        <div role="img" aria-label={`Comparação de energia gerada em quilowatt-hora por inversor. ${chartData.map((item) => `${item.name}: ${numberFormat.format(item.energia)} kWh`).join('; ')}`}>
                            <ResponsiveContainer width="100%" height={chartHeight}>
                                <BarChart data={chartData} layout="vertical" margin={{ top: 2, right: 18, bottom: 2, left: 0 }}>
                                    <CartesianGrid horizontal={false} stroke="var(--border)" strokeDasharray="3 5" />
                                    <XAxis
                                        type="number"
                                        tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                                        tickLine={false}
                                        axisLine={{ stroke: 'var(--border)' }}
                                        tickFormatter={(value: number) => numberFormat.format(value)}
                                        label={{ value: 'Energia (kWh)', position: 'insideBottomRight', offset: -2, fill: 'var(--muted-foreground)', fontSize: 11 }}
                                    />
                                    <YAxis
                                        type="category"
                                        dataKey="name"
                                        width={100}
                                        tick={{ fill: 'var(--foreground)', fontSize: 12 }}
                                        tickLine={false}
                                        axisLine={false}
                                    />
                                    <Tooltip
                                        cursor={{ fill: 'var(--muted)', fillOpacity: 0.55 }}
                                        contentStyle={{ backgroundColor: 'var(--popover)', border: '1px solid var(--border)', borderRadius: '10px', color: 'var(--popover-foreground)', boxShadow: 'var(--shadow-popover)' }}
                                        labelStyle={{ color: 'var(--foreground)', fontWeight: 600, marginBottom: 4 }}
                                        formatter={(value: number) => [`${numberFormat.format(value)} kWh`, 'Energia gerada']}
                                    />
                                    <Bar dataKey="energia" name="Energia gerada" fill="var(--chart-1)" radius={[0, 5, 5, 0]} barSize={22} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </section>

                    <section className="border-t border-border pt-5" aria-labelledby="inverter-power-title">
                        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                            <h3 id="inverter-power-title" className="text-sm font-semibold text-foreground">Potência registrada</h3>
                            <span className="text-xs text-muted-foreground">Quilowatts (kW)</span>
                        </div>
                        <div role="img" aria-label={`Comparação de potência de pico e média em quilowatts por inversor. ${chartData.map((item) => `${item.name}: pico ${numberFormat.format(item.potenciaPico)} kW, média ${numberFormat.format(item.potenciaMedia)} kW`).join('; ')}`}>
                            <ResponsiveContainer width="100%" height={chartHeight}>
                                <BarChart data={chartData} layout="vertical" margin={{ top: 2, right: 18, bottom: 2, left: 0 }} barGap={4}>
                                    <CartesianGrid horizontal={false} stroke="var(--border)" strokeDasharray="3 5" />
                                    <XAxis
                                        type="number"
                                        tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                                        tickLine={false}
                                        axisLine={{ stroke: 'var(--border)' }}
                                        tickFormatter={(value: number) => numberFormat.format(value)}
                                        label={{ value: 'Potência (kW)', position: 'insideBottomRight', offset: -2, fill: 'var(--muted-foreground)', fontSize: 11 }}
                                    />
                                    <YAxis
                                        type="category"
                                        dataKey="name"
                                        width={100}
                                        tick={{ fill: 'var(--foreground)', fontSize: 12 }}
                                        tickLine={false}
                                        axisLine={false}
                                    />
                                    <Tooltip
                                        cursor={{ fill: 'var(--muted)', fillOpacity: 0.55 }}
                                        contentStyle={{ backgroundColor: 'var(--popover)', border: '1px solid var(--border)', borderRadius: '10px', color: 'var(--popover-foreground)', boxShadow: 'var(--shadow-popover)' }}
                                        labelStyle={{ color: 'var(--foreground)', fontWeight: 600, marginBottom: 4 }}
                                        formatter={(value: number, name: string) => [`${numberFormat.format(value)} kW`, name]}
                                    />
                                    <Bar dataKey="potenciaPico" name="Pico" fill="var(--chart-2)" radius={[0, 5, 5, 0]} barSize={15} />
                                    <Bar dataKey="potenciaMedia" name="Média" fill="var(--chart-3)" radius={[0, 5, 5, 0]} barSize={15} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 pl-[100px] text-xs text-muted-foreground" aria-label="Legenda de potência">
                            <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-chart-2" aria-hidden="true" /> Pico (kW)</span>
                            <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-chart-3" aria-hidden="true" /> Média (kW)</span>
                        </div>
                    </section>
                </div>
            )}
        </section>
    );
}
