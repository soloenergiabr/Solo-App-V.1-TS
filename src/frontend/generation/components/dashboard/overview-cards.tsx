'use client';

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Zap, TrendingUp, Activity, Database, ArrowUp, ArrowDown } from "lucide-react";
import { DashboardAnalytics } from "../../hooks/use-generation-dashboard";

interface OverviewCardsProps {
    analytics: DashboardAnalytics;
    isRealTime?: boolean;
}

export function OverviewCards({ analytics, isRealTime = false }: OverviewCardsProps) {
    const { overview, comparison } = analytics;

    const formatNumber = (num: number) => {
        return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(num);
    };

    const formatPercentage = (num: number) => {
        const formatted = Math.abs(num).toFixed(1);
        return num >= 0 ? `+${formatted}%` : `-${formatted}%`;
    };

    const cards = isRealTime ? [
        // Cards para Tempo Real (foco em potência)
        {
            title: "Potência Atual",
            value: `${formatNumber(overview.totalPower)} kW`,
            icon: Activity,
            description: "Potência em tempo real",
            change: comparison?.percentageChange?.power,
            color: "text-primary",
            bgColor: "bg-primary/10",
        },
        {
            title: "Geração Hoje",
            value: `${formatNumber(overview.totalEnergy)} kWh`,
            icon: Zap,
            description: "Energia gerada hoje",
            change: comparison?.percentageChange?.energy,
            color: "text-energy",
            bgColor: "bg-energy/10",
        },
        {
            title: "Pico de Potência",
            value: `${formatNumber(overview.peakPower)} kW`,
            icon: TrendingUp,
            description: overview.peakPowerTimestamp 
                ? `Às ${new Date(overview.peakPowerTimestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                : "Pico do dia",
            color: "text-success",
            bgColor: "bg-success/10",
        },
        {
            title: "Inversores Ativos",
            value: `${overview.activeInverters}/${overview.totalInverters}`,
            icon: Database,
            description: "Gerando agora",
            color: "text-text-secondary",
            bgColor: "bg-muted",
        },
    ] : [
        // Cards para Histórico (foco em energia)
        {
            title: "Energia Total",
            value: `${formatNumber(overview.totalEnergy)} kWh`,
            icon: Zap,
            description: "Energia gerada no período",
            change: comparison?.percentageChange?.energy,
            color: "text-energy",
            bgColor: "bg-energy/10",
        },
        {
            title: "Potência Média",
            value: `${formatNumber(overview.averagePower)} kW`,
            icon: Activity,
            description: "Média do período",
            change: comparison?.percentageChange?.power,
            color: "text-primary",
            bgColor: "bg-primary/10",
        },
        {
            title: "Pico de Potência",
            value: `${formatNumber(overview.peakPower)} kW`,
            icon: TrendingUp,
            description: overview.peakPowerTimestamp 
                ? `Em ${new Date(overview.peakPowerTimestamp).toLocaleDateString('pt-BR')}`
                : "Pico registrado",
            color: "text-success",
            bgColor: "bg-success/10",
        },
        {
            title: "Pontos de Dados",
            value: `${overview.totalDataPoints}`,
            icon: Database,
            description: `${overview.activeInverters} inversores`,
            color: "text-text-secondary",
            bgColor: "bg-muted",
        },
    ];

    return (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {cards.map((card, index) => {
                const Icon = card.icon;
                const hasPositiveChange = card.change !== undefined && card.change >= 0;
                
                return (
                    <Card key={index} className="min-w-0 border-border/80 shadow-surface">
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                            <CardTitle className="text-sm font-medium leading-snug">
                                {card.title}
                            </CardTitle>
                            <div className={`${card.bgColor} p-2 rounded-lg`}>
                                <Icon className={`size-4 ${card.color}`} />
                            </div>
                        </CardHeader>
                        <CardContent>
                            <div className="break-words font-display text-2xl font-semibold tracking-tight">{card.value}</div>
                            <div className="flex items-center justify-between mt-1">
                                <p className="text-xs text-muted-foreground">
                                    {card.description}
                                </p>
                                {card.change !== undefined && (
                                    <div className={`flex items-center text-xs font-medium ${
                                        hasPositiveChange ? 'text-success' : 'text-destructive'
                                    }`}>
                                        {hasPositiveChange ? (
                                            <ArrowUp className="size-3 mr-1" />
                                        ) : (
                                            <ArrowDown className="size-3 mr-1" />
                                        )}
                                        {formatPercentage(card.change)}
                                    </div>
                                )}
                            </div>
                        </CardContent>
                    </Card>
                );
            })}
        </div>
    );
}
