'use client';

import { useClub } from '../hooks';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { OffersList } from './offers-list';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { Gift, Coins } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export function ClubDashboard() {
    const { balance } = useClub();

    if (balance.isLoading) {
        return (
            <div className="space-y-5" aria-label="Carregando Clube Solo">
                <Skeleton className="h-28 w-full rounded-2xl" />
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {[1, 2, 3].map((item) => <Skeleton key={item} className="h-72 rounded-2xl" />)}
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Balance Quick View */}
            <Card className="overflow-hidden border-primary/20 bg-gradient-to-r from-primary/10 via-card to-card shadow-surface">
                <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                    <div className="flex min-w-0 items-center gap-3">
                            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10">
                            <Coins className="size-5 text-primary" />
                            </span>
                            <div>
                                <p className="text-sm text-muted-foreground">Seu saldo disponível</p>
                                <p className="font-display text-2xl font-semibold tracking-tight text-foreground">
                                    {balance.balance?.balance || 0} <span className="text-sm font-normal text-muted-foreground">Solo Coins</span>
                                </p>
                            </div>
                    </div>
                    <Button variant="outline" size="sm" asChild className="w-full sm:w-auto">
                        <Link href="/solo-coins">Ver saldo e movimentações</Link>
                    </Button>
                </CardContent>
            </Card>
            {balance.error && (
                <Alert variant="destructive" className="border-destructive/30">
                    <AlertTitle>Não foi possível carregar seu saldo</AlertTitle>
                    <AlertDescription>{balance.error}</AlertDescription>
                    <Button variant="outline" size="sm" onClick={() => balance.refetch()} className="mt-3">
                        Tentar novamente
                    </Button>
                </Alert>
            )}

            {/* Offers Catalog */}
            <div>
                <div className="pb-2">
                    <div className="flex items-center gap-2">
                        <Gift className="size-5 text-primary" />
                        <CardTitle className="font-display text-xl">Ofertas disponíveis</CardTitle>
                    </div>
                    <CardDescription className="mt-1">
                        Troque seus Solo Coins por prêmios exclusivos dos nossos parceiros
                    </CardDescription>
                </div>
                <div className='pt-4'>
                    <OffersList />
                </div>
            </div>
        </div>
    );
}
