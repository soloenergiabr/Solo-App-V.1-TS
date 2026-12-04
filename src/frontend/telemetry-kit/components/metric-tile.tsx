import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

export function MetricTile({
    label,
    value,
    sublabel,
    icon,
    className,
    size = "default",
}: {
    label: string
    value: ReactNode
    sublabel?: ReactNode
    icon?: ReactNode
    className?: string
    size?: "default" | "metric"
}) {
    return (
        <div
            data-slot="metric-tile"
            className={cn(
                "flex min-w-0 flex-col gap-1.5 rounded-2xl border border-border/80 bg-card p-4 shadow-surface transition-colors",
                className,
            )}
        >
            <span className="flex items-center gap-1.5 text-xs font-semibold tracking-[0.08em] text-muted-foreground">
                {icon}
                {label}
            </span>
            <span className={cn(
                "break-words font-display font-semibold tracking-tight text-foreground",
                size === "metric" ? "text-2xl leading-metric sm:text-metric" : "text-xl leading-tight sm:text-2xl",
            )}>
                {value}
            </span>
            {sublabel ? (
                <span className="text-xs leading-relaxed text-muted-foreground">{sublabel}</span>
            ) : null}
        </div>
    )
}
