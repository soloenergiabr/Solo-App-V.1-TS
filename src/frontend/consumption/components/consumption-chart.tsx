'use client';

import { useMemo, useState } from 'react';
import {
    Bar,
    BarChart,
    CartesianGrid,
    Legend,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { addMonths, format, getYear, startOfYear } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { AlertCircle, BarChart3, CircleDollarSign } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

interface ConsumptionChartProps {
    data: {
        competenceDate: string;
        consumptionKwh: number;
        injectedEnergyKwh: number;
        tariffPerKwh: number;
        totalBillValue: number;
    }[];
    periodLabel: string;
}

type ChartMode = 'energy' | 'savings';

const numberFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const currencyFormat = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 2,
});
const currencyAxisFormat = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    notation: 'compact',
    maximumFractionDigits: 1,
});

export function ConsumptionChart({ data, periodLabel }: ConsumptionChartProps) {
    const [mode, setMode] = useState<ChartMode>('energy');
    const year = Number.parseInt(periodLabel, 10);

    const chartData = useMemo(() => {
        if (!Number.isFinite(year)) return [];

        const yearStart = startOfYear(new Date(year, 0, 1));
        const dataByMonth = new Map<number, ConsumptionChartProps['data'][number]>();

        data.forEach((item) => {
            const [yearText, monthText] = item.competenceDate.split('T')[0].split('-');
            const itemYear = Number(yearText);
            const monthIndex = Number(monthText) - 1;
            if (itemYear === year && monthIndex >= 0 && monthIndex < 12) {
                dataByMonth.set(monthIndex, item);
            }
        });

        return Array.from({ length: 12 }, (_, monthIndex) => {
            const month = addMonths(yearStart, monthIndex);
            const item = dataByMonth.get(monthIndex);
            const savings = item
                ? Math.max(0, (item.consumptionKwh + item.injectedEnergyKwh) * item.tariffPerKwh - item.totalBillValue)
                : null;

            return {
                name: format(month, 'MMM', { locale: ptBR }),
                fullDate: month.toISOString(),
                consumption: item?.consumptionKwh ?? null,
                injected: item?.injectedEnergyKwh ?? null,
                savings,
            };
        });
    }, [data, year]);

    const recordedMonths = data.filter((item) => {
        const itemYear = getYear(new Date(`${item.competenceDate.split('T')[0]}T12:00:00`));
        return itemYear === year;
    }).length;

    return (
        <section aria-labelledby="consumption-chart-title">
            <header className="flex flex-col gap-3 px-4 pt-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <h2 id="consumption-chart-title" className="text-base font-semibold text-foreground">
                        Histórico de energia · {periodLabel}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                        {mode === 'energy'
                            ? 'Compare a energia consumida com a energia injetada, mês a mês.'
                            : 'Veja a economia estimada em cada mês com conta registrada.'}
                    </p>
                </div>
                <div
                    role="tablist"
                    aria-label="Métrica do histórico"
                    className="inline-flex w-full rounded-xl border border-border bg-muted/50 p-1 sm:w-auto"
                >
                    <button
                        type="button"
                        role="tab"
                        aria-selected={mode === 'energy'}
                        onClick={() => setMode('energy')}
                        className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors sm:flex-none ${
                            mode === 'energy' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        <BarChart3 className="size-3.5" />
                        Energia
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={mode === 'savings'}
                        onClick={() => setMode('savings')}
                        className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors sm:flex-none ${
                            mode === 'savings' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        <CircleDollarSign className="size-3.5" />
                        Economia
                    </button>
                </div>
            </header>

            {data.length === 0 ? (
                <div className="px-4 pb-4 pt-3">
                    <Alert>
                        <AlertCircle className="size-4" />
                        <AlertTitle>Sem contas neste período</AlertTitle>
                        <AlertDescription>
                            Quando houver contas registradas em {periodLabel}, os valores mensais aparecerão aqui.
                        </AlertDescription>
                    </Alert>
                </div>
            ) : (
                <>
                    <p className="px-4 pt-2 text-xs text-muted-foreground">
                        {recordedMonths} {recordedMonths === 1 ? 'mês com dados' : 'meses com dados'} · {mode === 'energy' ? 'unidade: kWh' : 'unidade: R$'} · meses sem fatura ficam sem barra, não como zero.
                    </p>
                    <div
                        className="h-[300px] min-w-0 px-2 pb-4 pt-2 sm:h-[360px] sm:px-4"
                        role="img"
                        aria-label={
                            mode === 'energy'
                                ? `Consumo e energia injetada em quilowatt-hora por mês em ${periodLabel}`
                                : `Economia estimada em reais por mês em ${periodLabel}`
                        }
                    >
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barCategoryGap="24%">
                                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 6" />
                                <XAxis
                                    dataKey="name"
                                    tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                                    tickLine={false}
                                    axisLine={false}
                                    tickMargin={10}
                                />
                                <YAxis
                                    tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                                    tickLine={false}
                                    axisLine={false}
                                    width={52}
                                    tickFormatter={(value: number) =>
                                        mode === 'savings' ? currencyAxisFormat.format(value) : numberFormat.format(value)
                                    }
                                />
                                <Tooltip
                                    cursor={{ fill: 'var(--muted)', fillOpacity: 0.28 }}
                                    contentStyle={{
                                        backgroundColor: 'var(--popover)',
                                        border: '1px solid var(--border)',
                                        borderRadius: '0.75rem',
                                        color: 'var(--popover-foreground)',
                                        boxShadow: 'var(--shadow-popover)',
                                    }}
                                    labelStyle={{ color: 'var(--foreground)', fontWeight: 600, marginBottom: 4 }}
                                    formatter={(value, name) => {
                                        if (typeof value !== 'number') return ['Sem registro', String(name)];
                                        if (mode === 'savings') return [currencyFormat.format(value), 'Economia estimada'];
                                        const label = name === 'Consumo' ? 'Consumo' : 'Energia injetada';
                                        return [`${numberFormat.format(value)} kWh`, label];
                                    }}
                                />
                                {mode === 'energy' ? (
                                    <>
                                        <Legend
                                            verticalAlign="top"
                                            align="left"
                                            height={30}
                                            iconType="circle"
                                            wrapperStyle={{ fontSize: 12, color: 'var(--muted-foreground)' }}
                                        />
                                        <Bar dataKey="consumption" name="Consumo" fill="var(--chart-1)" radius={[5, 5, 1, 1]} maxBarSize={28} />
                                        <Bar dataKey="injected" name="Energia injetada" fill="var(--chart-4)" radius={[5, 5, 1, 1]} maxBarSize={28} />
                                    </>
                                ) : (
                                    <Bar dataKey="savings" name="Economia estimada" fill="var(--chart-3)" radius={[6, 6, 1, 1]} maxBarSize={36} />
                                )}
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </>
            )}
        </section>
    );
}
