'use client';

import { GlowChart, formatKwh, formatKw } from '@/frontend/telemetry-kit';
import { chartLabel, type DashboardAnalytics, type DashboardFilters } from '../../hooks/use-generation-dashboard';

interface AdaptiveChartProps {
    analytics: DashboardAnalytics;
    viewType: DashboardFilters['generationUnitType'];
}

const PERIOD_COPY: Record<NonNullable<DashboardFilters['generationUnitType']>, { title: string; description: string }> = {
    real_time: {
        title: 'Potência ao longo do dia',
        description: 'Curva baseada nas leituras reais recebidas do inversor, sem completar lacunas.',
    },
    day: {
        title: 'Geração por dia',
        description: 'Compare a energia registrada em cada dia do mês.',
    },
    week: {
        title: 'Geração por dia da semana',
        description: 'Compare os sete dias usando barras de energia gerada.',
    },
    month: {
        title: 'Geração por mês',
        description: 'Compare a energia registrada em cada mês do ano.',
    },
    year: {
        title: 'Histórico anual',
        description: 'Compare os totais de energia registrados por ano.',
    },
};

export function AdaptiveChart({ analytics, viewType = 'real_time' }: AdaptiveChartProps) {
    const period = PERIOD_COPY[viewType];
    const isLive = viewType === 'real_time';
    const chartData = analytics.timeSeries.map((point) => ({
        label: chartLabel(point.timestamp, viewType),
        energy: point.energy,
        power: point.power,
    }));
    const periodLabel = isLive
        ? 'Hoje'
        : analytics.filters.startDate && analytics.filters.endDate
            ? `${new Intl.DateTimeFormat('pt-BR').format(new Date(analytics.filters.startDate))} – ${new Intl.DateTimeFormat('pt-BR').format(new Date(analytics.filters.endDate))}`
            : 'Todo o histórico disponível';

    return (
        <section className="space-y-2" aria-labelledby="client-generation-chart-title">
            <div>
                <h2 id="client-generation-chart-title" className="text-base font-semibold text-foreground">
                    {period.title}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                    {period.description}
                </p>
            </div>
            <GlowChart
                mode={isLive ? 'line' : 'bar'}
                bars={!isLive}
                data={chartData}
                dataKey={isLive ? 'power' : 'energy'}
                xKey="label"
                valueLabel={isLive ? 'Potência' : 'Energia'}
                unitLabel={isLive ? 'kW' : 'kWh'}
                periodLabel={periodLabel}
                showLegend
                valueFormatter={isLive ? formatKw : formatKwh}
                height={320}
            />
        </section>
    );
}
