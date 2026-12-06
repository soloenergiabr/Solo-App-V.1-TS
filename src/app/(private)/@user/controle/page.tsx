'use client';

import { withAuth } from '@/frontend/auth/contexts/auth-context';
import { useControleOverview } from '@/frontend/controle/hooks/use-controle-overview';
import { CockpitSummary } from '@/frontend/controle/cockpit-summary';
import { OnboardingChecklist } from '@/frontend/controle/components/onboarding-checklist';
import { LifetimeStrip } from '@/frontend/controle/components/lifetime-strip';
import { PageHeader, PageLayout } from '@/components/ui/page-layout';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { Activity, AlertCircle, Zap } from 'lucide-react';
import Link from 'next/link';
import {
    PaybackGauge,
    MetricTile,
    StatusRing,
    LiveBadge,
    formatBRL,
    formatKwh,
    formatKw,
    type TelemetryStatus,
} from '@/frontend/telemetry-kit';

function ControlePage() {
    const { overview, isLoading, error } = useControleOverview();

    if (error) {
        return (
            <PageLayout header={<PageHeader title="Controle" subtitle="Você no controle da sua energia." />}>
                <Alert variant="destructive" className="border-destructive/30">
                    <AlertCircle className="size-4" />
                    <AlertTitle>Não foi possível carregar seu resumo</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            </PageLayout>
        );
    }

    return (
        <PageLayout
            header={
                <PageHeader
                    title="Controle"
                    subtitle="Você no controle da sua energia. Veja sua geração, economia e retorno."
                />
            }
        >
            <div className="flex-1 overflow-y-auto">
                <div className="space-y-4">
                    {/* Loading State */}
                    {isLoading && !overview ? (
                        <div className="space-y-4">
                            <Skeleton className="h-10 w-24" />
                            <Skeleton className="h-48" />
                            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                                {[...Array(4)].map((_, i) => (
                                    <Skeleton key={i} className="h-24" />
                                ))}
                            </div>
                            <Skeleton className="h-24" />
                            <Skeleton className="h-24" />
                            <Skeleton className="h-32" />
                        </div>
                    ) : overview ? (
                        <>
                            {/* Header: LiveBadge + period label */}
                            <div className="flex items-center justify-between">
                                <span className="text-sm font-medium text-muted-foreground">Este mês</span>
                                <LiveBadge label="ao vivo" />
                            </div>

                            {/* PaybackGauge hero */}
                            {overview.investment.totalInvested > 0 && overview.investment.returned > 0 && (
                                <PaybackGauge
                                    totalInvested={overview.investment.totalInvested}
                                    returned={overview.investment.returned}
                                    payoffLabel={overview.investment.expectedPayoffLabel ?? undefined}
                                />
                            )}

                            {/* 4 indicadores do mês: 2x2 no celular, linha única no desktop */}
                            {[overview.month.moneySaved, overview.month.energyGeneratedKwh, overview.month.energyConsumedKwh, overview.month.returnVsInvestment].some((value) => value !== 0) ? (
                            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                                {overview.month.moneySaved !== 0 && (
                                <MetricTile
                                    label="DINHEIRO"
                                    value={formatBRL(overview.month.moneySaved)}
                                    sublabel="economizado"
                                    size="metric"
                                />
                                )}
                                {overview.month.energyGeneratedKwh !== 0 && (
                                <MetricTile
                                    label="ENERGIA"
                                    value={formatKwh(overview.month.energyGeneratedKwh)}
                                    sublabel="gerada"
                                    size="metric"
                                />
                                )}
                                {overview.month.energyConsumedKwh !== 0 && (
                                <MetricTile
                                    label="CONSUMO"
                                    value={formatKwh(overview.month.energyConsumedKwh)}
                                    sublabel="consumida"
                                />
                                )}
                                {overview.month.returnVsInvestment !== 0 && (
                                <MetricTile
                                    label="RETORNO"
                                    value={formatBRL(overview.month.returnVsInvestment)}
                                    sublabel={`${overview.month.monthChangePercent > 0 ? '+' : ''}${overview.month.monthChangePercent}%`}
                                />
                                )}
                            </div>
                            ) : (
                                <p className="rounded-xl border border-border/70 bg-muted/20 p-4 text-sm text-muted-foreground">
                                    Ainda não há indicadores mensais disponíveis.
                                </p>
                            )}

                            {/* LifetimeStrip */}
                            <LifetimeStrip
                                totalGeneratedKwh={overview.lifetime.totalGeneratedKwh}
                                totalReturn={overview.lifetime.totalReturn}
                                monthsActive={overview.lifetime.monthsActive}
                                co2AvoidedTons={overview.lifetime.co2AvoidedTons}
                            />

                            {/* Per-account StatusRing strip */}
                            {overview.accounts.length > 0 && (
                                <div className="flex flex-wrap gap-4 rounded-2xl border bg-card p-4">
                                    {overview.accounts.map((account) => (
                                        <StatusRing
                                            key={account.id}
                                            label={account.name}
                                            status={account.status as TelemetryStatus}
                                        />
                                    ))}
                                </div>
                            )}

                            {/* Live generation peek card */}
                            <Link href="/dashboard" className="block">
                                <div className="flex items-center justify-between rounded-2xl border bg-card p-4 hover:bg-card/80 transition-colors">
                                    <div className="flex items-center gap-3">
                                        <Zap className="h-5 w-5 text-primary" />
                                        <div>
                                            <p className="text-xs font-medium tracking-wide text-muted-foreground">GERAÇÃO AGORA</p>
                                            <p className="font-display text-2xl font-semibold text-foreground">
                                                {formatKw(overview.liveGenerationKw)}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex w-32 items-center justify-center gap-2 rounded-xl border border-border bg-muted/30 px-3 py-4">
                                        <Activity className="size-4 text-primary motion-safe:animate-pulse" aria-hidden="true" />
                                        <span className="text-xs font-medium text-muted-foreground">Leitura atual</span>
                                    </div>
                                </div>
                            </Link>

                        </>
                    ) : (
                        <Alert>
                            <AlertCircle className="h-4 w-4" />
                            <AlertTitle>Nenhum dado disponível</AlertTitle>
                            <AlertDescription>
                                Não há dados de Controle para exibir no momento.
                            </AlertDescription>
                        </Alert>
                    )}
                    {/* Os próximos passos e detalhes seguem os indicadores, mas continuam visíveis sem dados. */}
                    <OnboardingChecklist />
                    <CockpitSummary />
                </div>
            </div>
        </PageLayout>
    );
}

export default withAuth(ControlePage);
