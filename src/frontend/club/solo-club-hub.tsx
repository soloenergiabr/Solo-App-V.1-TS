"use client"

import Link from "next/link"
import { ArrowUpRight, Coins, Gift, Ticket } from "lucide-react"
import { PageLayout, PageHeader } from "@/components/ui/page-layout"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { ClubSectionNav } from "./club-section-nav"

const navCards = [
    {
        title: "Clube Solo",
        description: "Vantagens e benefícios do seu clube.",
        href: "/club",
        icon: <Gift className="size-5 text-primary" />,
    },
    {
        title: "Meus Vouchers",
        description: "Seus vouchers e recompensas resgatadas.",
        href: "/vouchers",
        icon: <Ticket className="size-5 text-primary" />,
    },
    {
        title: "Solo Coins",
        description: "Acompanhe e use seus Solo Coins.",
        href: "/solo-coins",
        icon: <Coins className="size-5 text-primary" />,
    },
]

export function SoloClubHub() {
    return (
        <PageLayout
            header={
                <PageHeader
                    title="Solo Club"
                    subtitle="Suas recompensas, vouchers e Solo Coins em um só lugar"
                />
            }
        >
            <div className="space-y-4">
              <ClubSectionNav />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {navCards.map((card) => (
                    <Link
                        key={card.href}
                        href={card.href}
                    className="group rounded-3xl outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                    <Card className="relative h-full overflow-hidden border-border/80 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-primary/40 group-hover:shadow-surface">
                        <CardHeader className="pb-3">
                            <div className="flex items-start justify-between gap-4">
                                <div className="flex size-11 items-center justify-center rounded-xl border border-primary/20 bg-primary/10">
                                    {card.icon}
                                </div>
                                <ArrowUpRight className="size-4 text-muted-foreground transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary" />
                                </div>
                            <CardTitle className="pt-3 text-xl">{card.title}</CardTitle>
                            </CardHeader>
                        <CardContent className="pt-0">
                            <CardDescription className="max-w-sm text-sm leading-relaxed">{card.description}</CardDescription>
                            </CardContent>
                        </Card>
                    </Link>
                ))}
              </div>
            </div>
        </PageLayout>
    )
}
