import { TrophyIcon, TrendingUp } from "lucide-react";

interface SavingsCardProps {
    totalSavings: number;
    lastMonthSavings?: number;
}

export function SavingsCard({ totalSavings, lastMonthSavings }: SavingsCardProps) {
    const formatCurrency = (value: number) => {
        return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
    };

    const metrics = [
        {
            label: "Economia Total",
            value: formatCurrency(totalSavings),
            icon: TrophyIcon,
            color: "text-primary",
            amount: totalSavings,
        },
        {
            label: "Economia Último Mês",
            value: formatCurrency(lastMonthSavings ?? 0),
            icon: TrendingUp,
            color: "text-primary",
            amount: lastMonthSavings ?? 0,
        },
    ].filter((metric) => metric.amount > 0);

    if (metrics.length === 0) {
        return (
            <p className="rounded-xl border border-border/70 bg-muted/20 p-4 text-sm text-muted-foreground">
                Ainda não há economia registrada neste período.
            </p>
        );
    }

    return (
        <div className="grid grid-cols-2 gap-3">
            {metrics.map((metric, index) => {
                const Icon = metric.icon;
                return (
                    <div key={index} className="flex flex-col items-center justify-center p-4 rounded-lg bg-card border shadow-sm">
                        <Icon className={`h-5 w-5 mb-2 ${metric.color}`} />
                        <div className="text-2xl font-bold text-center">{metric.value}</div>
                        <div className="text-xs text-muted-foreground text-center mt-1">
                            {metric.label}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
