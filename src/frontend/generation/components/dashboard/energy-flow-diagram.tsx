'use client';

import { Activity, ArrowDown, Cpu, House, Sun, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatKw } from '@/frontend/telemetry-kit';

interface EnergyFlowDiagramProps {
    powerKw: number;
    lastUpdated?: string;
}

function formatReadingTime(value?: string) {
    if (!value) return 'Aguardando leitura';
    return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

export function EnergyFlowDiagram({ powerKw, lastUpdated }: EnergyFlowDiagramProps) {
    const isGenerating = powerKw > 0;

    return (
        <section
            className="rounded-2xl border border-border/80 bg-card p-4 shadow-surface sm:p-5"
            aria-labelledby="energy-flow-title"
            aria-describedby="energy-flow-disclaimer"
        >
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <div className="flex items-center gap-2">
                        <Activity className="size-4 text-primary" aria-hidden="true" />
                        <h2 id="energy-flow-title" className="font-display text-base font-semibold text-foreground">
                            Fluxo de energia
                        </h2>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Geração medida pelo inversor e caminhos da energia.
                    </p>
                </div>
                <span className="text-xs text-muted-foreground">
                    Última leitura: <time>{formatReadingTime(lastUpdated)}</time>
                </span>
            </header>

            <div className="relative mt-5">
                <svg
                    className="energy-flow-lines"
                    viewBox="0 0 960 220"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                >
                    <path d="M280 110 H360" className={isGenerating ? 'energy-flow-line energy-flow-line-active' : 'energy-flow-line'} />
                    <path d="M600 110 H650 C675 110 670 70 690 70" className={isGenerating ? 'energy-flow-line energy-flow-line-illustrative energy-flow-line-active' : 'energy-flow-line energy-flow-line-illustrative'} />
                    <path d="M600 110 H650 C675 110 670 150 690 150" className={isGenerating ? 'energy-flow-line energy-flow-line-illustrative energy-flow-line-active energy-flow-line-delayed' : 'energy-flow-line energy-flow-line-illustrative'} />
                </svg>

                <div className="energy-flow-grid">
                    <FlowNode
                        icon={<Sun className="size-5" />}
                        title="Painéis solares"
                        subtitle={isGenerating ? 'Gerando energia' : 'Sem geração neste momento'}
                        active={isGenerating}
                    />
                    <div className={`energy-flow-mobile-arrow ${isGenerating ? 'energy-flow-mobile-arrow-active' : ''}`} aria-hidden="true">
                        <ArrowDown className="size-4" />
                    </div>
                    <FlowNode
                        icon={<Cpu className="size-5" />}
                        title="Inversor"
                        subtitle={isGenerating ? formatKw(powerKw) : 'Aguardando potência'}
                        active={isGenerating}
                        emphasis
                    />
                    <div className={`energy-flow-mobile-arrow ${isGenerating ? 'energy-flow-mobile-arrow-active' : ''}`} aria-hidden="true">
                        <ArrowDown className="size-4" />
                    </div>
                    <div className="energy-flow-branches">
                        <FlowNode
                            icon={<House className="size-4" />}
                            title="Casa"
                            subtitle="Consumo não medido"
                            compact
                        />
                        <FlowNode
                            icon={<Zap className="size-4" />}
                            title="Rede elétrica"
                            subtitle="Injeção não medida"
                            compact
                        />
                    </div>
                </div>
            </div>

            <p id="energy-flow-disclaimer" className="mt-3 text-xs leading-relaxed text-muted-foreground">
                A potência exibida vem do inversor. O caminho até casa e rede é ilustrativo: o app ainda não recebe medições separadas de consumo e injeção.
            </p>
        </section>
    );
}

function FlowNode({
    icon,
    title,
    subtitle,
    active = false,
    emphasis = false,
    compact = false,
}: {
    icon: ReactNode;
    title: string;
    subtitle: string;
    active?: boolean;
    emphasis?: boolean;
    compact?: boolean;
}) {
    return (
        <div
            className={`energy-flow-node ${active ? 'energy-flow-node-active' : ''} ${emphasis ? 'energy-flow-node-emphasis' : ''} ${compact ? 'energy-flow-node-compact' : ''}`}
        >
            <span className={`energy-flow-icon ${active ? 'text-primary' : 'text-muted-foreground'}`} aria-hidden="true">
                {icon}
            </span>
            <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-foreground">{title}</span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">{subtitle}</span>
            </span>
        </div>
    );
}
