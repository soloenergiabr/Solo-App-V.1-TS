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
                "flex flex-col gap-1 rounded-2xl border bg-card p-4",
                className,
            )}
        >
            <span className="flex items-center gap-1 text-xs font-medium tracking-wide text-muted-foreground">
                {icon}
                {label}
            </span>
            <span className={cn(
                "font-display font-semibold text-foreground",
                size === "metric" ? "text-2xl leading-metric sm:text-metric" : "text-2xl",
            )}>
                {value}
            </span>
            {sublabel ? (
                <span className="text-xs text-muted-foreground">{sublabel}</span>
            ) : null}
        </div>
    )
}
