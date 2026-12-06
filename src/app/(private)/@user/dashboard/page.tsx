'use client';

import { withAuth } from '@/frontend/auth/contexts/auth-context';
import { chartLabel, useGenerationDashboard, type DashboardAnalytics, type DashboardFilters } from '@/frontend/generation/hooks/use-generation-dashboard';
import { PeriodTabs } from '@/frontend/generation/components/dashboard/period-tabs';
import { InvertersTable } from '@/frontend/generation/components/dashboard/inverters-table';
import { InvertersComparisonChart } from '@/frontend/generation/components/dashboard/inverters-comparison-chart';
import { InverterMultiSelect } from '@/components/ui/inverter-multi-select';
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { AlertCircle, Filter, Zap, Activity, TrendingUp, Database } from "lucide-react";
import { PageHeader, PageLayout } from '@/components/ui/page-layout';
import { EfficiencyGauge } from '@/frontend/generation/components/dashboard/efficiency-gauge';
import { EnergyFlowDiagram } from '@/frontend/generation/components/dashboard/energy-flow-diagram';
import { ExportMenu, downloadCsv } from '@/frontend/lib/export';
import { format } from 'date-fns';
import {
    MetricTile,
    GlowChart,
    LiveBadge,
    StatusRing,
    formatKwh,
    formatKw,
    formatPercent,
    type TelemetryStatus,
} from '@/frontend/telemetry-kit';

// Derive a telemetry status for each inverter from the data we already have:
// no readings → unknown; readings but no power → atenção; otherwise ok.
function inverterStatus(inv: DashboardAnalytics['byInverter'][number]): TelemetryStatus {
    if (!inv.dataPoints || (inv.totalPower <= 0 && inv.peakPower <= 0)) return 'unknown';
    return 'ok';
}

type PeriodType = NonNullable<DashboardFilters['generationUnitType']>;

const PERIOD_TEXT: Record<PeriodType, { current: string; previous?: string }> = {
    real_time: { current: 'Hoje', previous: 'ontem' },
    week: { current: 'Nesta semana', previous: 'na semana anterior' },
    day: { current: 'Neste mês', previous: 'no mês anterior' },
    month: { current: 'Neste ano', previous: 'no ano anterior' },
    year: { current: 'Desde o início' },
};

// Frase simples que explica o período escolhido, com a comparação que o backend já calcula.
function periodSummary(type: PeriodType, analytics: DashboardAnalytics): string {
    const text = PERIOD_TEXT[type];
    const base = `${text.current}, seu sistema gerou ${formatKwh(analytics.overview.totalEnergy)}`;
    const previous = analytics.comparison?.previousPeriod?.totalEnergy ?? 0;
    const change = analytics.comparison?.percentageChange?.energy;
    if (!text.previous || previous <= 0 || change == null) return `${base}.`;
    if (Math.abs(change) < 1) return `${base}, praticamente o mesmo que ${text.previous}.`;
    return `${base}, ${formatPercent(Math.abs(change))} a ${change > 0 ? 'mais' : 'menos'} que ${text.previous}.`;
}

function GenerationDashboardPage() {
    const {
        analytics,
        isLoading,
        error,
        syncError,
        filters,
        updateFilters,
        refetch,
        goToPreviousPeriod,
        goToNextPeriod,
        goToToday,
        getCurrentPeriodLabel,
    } = useGenerationDashboard({});

    const handleInverterSelectionChange = (selectedIds: string[]) => {
        updateFilters({
            inverterIds: selectedIds.length > 0 ? selectedIds : undefined
        });
    };

    const periodType: PeriodType = filters.generationUnitType ?? 'real_time';
    const isRealTime = periodType === 'real_time';
    const hasPeriodMetrics = analytics
        ? isRealTime
            ? [analytics.overview.totalPower, analytics.overview.totalEnergy, analytics.overview.peakPower, analytics.overview.activeInverters].some((value) => value > 0)
            : [analytics.overview.totalEnergy, analytics.overview.averagePower, analytics.overview.peakPower, analytics.overview.totalDataPoints].some((value) => value > 0)
        : false;

    const chartData = (analytics?.timeSeries ?? []).map((point) => ({
        label: chartLabel(point.timestamp, periodType),
        energia: point.energy,
        potencia: point.power,
    }));
    const latestReading = analytics?.timeSeries.length
        ? analytics.timeSeries[analytics.timeSeries.length - 1]
        : undefined;
    const latestReadingTime = latestReading
        ? new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(new Date(latestReading.timestamp))
        : null;

    // CSV com a mesma série do gráfico (filtrada pelos inversores escolhidos).
    const exportCsv = () => {
        if (!analytics) return;
        const dateFormat = isRealTime ? 'dd/MM/yyyy HH:mm' : periodType === 'month' || periodType === 'year' ? 'MM/yyyy' : 'dd/MM/yyyy';
        const inverters = filters.inverterIds?.length
            ? analytics.byInverter.map((inv) => inv.inverterName).join(', ')
            : null;
        const columns = [isRealTime ? 'Data e hora' : 'Data', 'Energia (kWh)'];
        if (isRealTime) columns.push('Potência (kW)');
        if (inverters) columns.push('Inversores');
        const rows = analytics.timeSeries.map((point) => {
            const row: (string | number)[] = [format(new Date(point.timestamp), dateFormat), point.energy];
            if (isRealTime) row.push(point.power);
            if (inverters) row.push(inverters);
            return row;
        });
        downloadCsv(`geracao-${periodType}-${format(filters.currentDate ?? new Date(), 'yyyy-MM-dd')}`, columns, rows);
    };

    const efficiencyPct = analytics
        ? Math.min(100, Math.round((analytics.overview.averagePower / Math.max(1, analytics.overview.peakPower)) * 100))
        : 0;

    if (error) {
        return (
            <PageLayout
                header={<PageHeader title="Dashboard de Geração" subtitle="Você no controle da sua energia." />}
            >
                <Alert variant="destructive" className="border-destructive/30">
                    <AlertCircle className="size-4" />
                    <AlertTitle>Não foi possível carregar sua geração</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                    <Button variant="outline" size="sm" onClick={() => refetch()} className="mt-3">
                        Tentar novamente
                    </Button>
                </Alert>
            </PageLayout>
        );
    }

    return (
        <PageLayout
            header={
                <PageHeader
                    title="Dashboard de Geração"
                    subtitle="Você no controle da sua energia. Acompanhe a geração e o estado do seu sistema."
                    actions={<ExportMenu onCsv={exportCsv} disabled={!analytics} />}
                />
            }
        >
            {/* Content - Scrollable */}
            <div className="flex-1 overflow-y-auto">
                <div className="space-y-4">
                    {/* Loading State */}
                    {isLoading && !analytics ? (
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-3">
                                {[...Array(4)].map((_, i) => (
                                    <Skeleton key={i} className="h-24" />
                                ))}
                            </div>
                            <Skeleton className="h-10" />
                            <Skeleton className="h-[300px]" />
                        </div>
                    ) : analytics ? (
                        <>
                            {syncError && (
                                <Alert variant="destructive">
                                    <AlertCircle className="h-4 w-4" />
                                    <AlertTitle>Atenção na sincronização</AlertTitle>
                                    <AlertDescription>{syncError}</AlertDescription>
                                </Alert>
                            )}

                            {/* Indicador ao vivo */}
                            {isRealTime && (
                                <div className="flex justify-end">
                                    <LiveBadge label="tempo real" />
                                </div>
                            )}

                            {/* Evita transformar um período sem leituras em vários indicadores zerados. */}
                            {hasPeriodMetrics ? (
                            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                                {isRealTime ? (
                                    <>
                                        {analytics.overview.totalPower > 0 && (
                                        <MetricTile
                                            label="POTÊNCIA ATUAL"
                                            value={formatKw(analytics.overview.totalPower)}
                                            sublabel="Quanto os painéis produzem neste momento"
                                            icon={<Activity className="size-4 text-primary" />}
                                            size="metric"
                                        />
                                        )}
                                        {analytics.overview.totalEnergy > 0 && (
                                        <MetricTile
                                            label="GERAÇÃO HOJE"
                                            value={formatKwh(analytics.overview.totalEnergy)}
                                            sublabel="Energia produzida desde o amanhecer"
                                            icon={<Zap className="size-4 text-primary" />}
                                            size="metric"
                                        />
                                        )}
                                        {analytics.overview.peakPower > 0 && (
                                        <MetricTile
                                            label="PICO DE POTÊNCIA"
                                            value={formatKw(analytics.overview.peakPower)}
                                            sublabel="Maior potência registrada no período"
                                            icon={<TrendingUp className="size-4 text-primary" />}
                                        />
                                        )}
                                        {analytics.overview.activeInverters > 0 && (
                                        <MetricTile
                                            label="INVERSORES ATIVOS"
                                            value={`${analytics.overview.activeInverters} / ${analytics.overview.totalInverters}`}
                                            sublabel="Equipamentos que enviaram dados hoje"
                                            icon={<Database className="size-4 text-primary" />}
                                        />
                                        )}
                                        {analytics.overview.averagePower > 0 && analytics.overview.peakPower > 0 && (
                                            <EfficiencyGauge percent={efficiencyPct} hint="Potência média em relação ao pico do dia" />
                                        )}
                                    </>
                                ) : (
                                    <>
                                        {analytics.overview.totalEnergy > 0 && (
                                        <MetricTile
                                            label="ENERGIA TOTAL"
                                            value={formatKwh(analytics.overview.totalEnergy)}
                                            sublabel="Soma de tudo o que foi gerado no período"
                                            icon={<Zap className="size-4 text-primary" />}
                                            size="metric"
                                        />
                                        )}
                                        {analytics.overview.averagePower > 0 && (
                                        <MetricTile
                                            label="POTÊNCIA MÉDIA"
                                            value={formatKw(analytics.overview.averagePower)}
                                            sublabel="Média das leituras do período"
                                            icon={<Activity className="size-4 text-primary" />}
                                        />
                                        )}
                                        {analytics.overview.peakPower > 0 && (
                                        <MetricTile
                                            label="PICO DE POTÊNCIA"
                                            value={formatKw(analytics.overview.peakPower)}
                                            sublabel="Maior potência registrada no período"
                                            icon={<TrendingUp className="size-4 text-primary" />}
                                        />
                                        )}
                                        {analytics.overview.totalDataPoints > 0 && (
                                        <MetricTile
                                            label="PONTOS DE DADOS"
                                            value={`${analytics.overview.totalDataPoints}`}
                                            sublabel="Leituras recebidas dos inversores"
                                            icon={<Database className="size-4 text-primary" />}
                                        />
                                        )}
                                    </>
                                )}
                            </div>
                            ) : (
                                <div className="rounded-xl border border-border/70 bg-muted/20 p-4 text-sm text-muted-foreground">
                                    Ainda não há valores positivos de geração ou potência neste período.
                                </div>
                            )}

                            {/* Status dos inversores */}
                            {analytics.byInverter.length > 0 && (
                                <div className="flex flex-wrap gap-4 rounded-2xl border bg-card p-4">
                                    {analytics.byInverter.map((inv) => (
                                        <StatusRing
                                            key={inv.inverterId}
                                            label={inv.inverterName}
                                            status={inverterStatus(inv)}
                                        />
                                    ))}
                                </div>
                            )}

                            {isRealTime && (
                                <EnergyFlowDiagram
                                    powerKw={analytics.overview.totalPower}
                                    lastUpdated={latestReading?.timestamp}
                                />
                            )}

                            {/* Tabs de Período */}
                            <PeriodTabs
                                filters={filters}
                                currentPeriodLabel={getCurrentPeriodLabel()}
                                onUpdateFilters={updateFilters}
                                onPreviousPeriod={goToPreviousPeriod}
                                onNextPeriod={goToNextPeriod}
                                onToday={goToToday}
                                onRefresh={refetch}
                                isLoading={isLoading}
                            />

                            {/* Filtro de Inversores */}
                            <div className="flex items-center gap-3 flex-wrap">
                                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                    <Filter className="h-4 w-4" />
                                    <span>Filtrar por inversor:</span>
                                </div>
                                <InverterMultiSelect
                                    selectedIds={filters.inverterIds || []}
                                    onSelectionChange={handleInverterSelectionChange}
                                    placeholder="Todos os inversores"
                                />
                            </div>

                            {/* Gráfico Principal */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <h2 className="font-display text-lg font-semibold text-foreground">
                                        {isRealTime ? 'Potência ao longo do dia' : periodType === 'week' ? 'Comparativo diário' : 'Geração de energia'}
                                    </h2>
                                    {isRealTime && <LiveBadge />}
                                </div>
                                <p className="text-sm text-muted-foreground" data-testid="period-summary">
                                    {isRealTime
                                        ? `${chartData.length} pontos em janelas de 5 min${latestReadingTime ? ` · última às ${latestReadingTime}` : ''}. Sincronização automática a cada 15 min com o painel aberto; sem interpolar lacunas.`
                                        : periodSummary(periodType, analytics)}
                                </p>
                                <GlowChart
                                    mode={isRealTime ? 'line' : 'bar'}
                                    bars={!isRealTime}
                                    data={chartData}
                                    dataKey={isRealTime ? 'potencia' : 'energia'}
                                    xKey="label"
                                    valueLabel={isRealTime ? 'Potência' : 'Energia'}
                                    unitLabel={isRealTime ? 'kW' : 'kWh'}
                                    periodLabel={getCurrentPeriodLabel()}
                                    showLegend
                                    valueFormatter={(value) =>
                                        isRealTime ? formatKw(value) : formatKwh(value)
                                    }
                                />
                            </div>

                            {/* Gráfico de Comparação de Inversores */}
                            {analytics.byInverter.length > 1 && (
                                <InvertersComparisonChart analytics={analytics} />
                            )}

                            {/* Tabela de Inversores */}
                            <InvertersTable analytics={analytics} />

                            {/* Footer Compacto */}
                            <div className="text-xs text-center text-muted-foreground py-2">
                                Última atualização: {new Date().toLocaleTimeString('pt-BR')}
                            </div>
                        </>
                    ) : (
                        <Alert>
                            <AlertCircle className="h-4 w-4" />
                            <AlertTitle>Nenhum dado disponível</AlertTitle>
                            <AlertDescription>
                                Não há dados de geração para exibir no momento.
                            </AlertDescription>
                        </Alert>
                    )}
                </div>
            </div>
        </PageLayout>
    );
}

export default withAuth(GenerationDashboardPage);

