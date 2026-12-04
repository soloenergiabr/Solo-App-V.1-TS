"use client"

import { useClubOffers } from '../hooks/useClubOffers';
import { useClub } from '../hooks';
import { OfferCard } from './offer-card';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Gift } from 'lucide-react';

export function OffersList() {
    const { offers, isLoading: isLoadingOffers, error, refreshOffers, redeemOffer, isRedeeming, redemptionCounts } = useClubOffers();
    const { balance } = useClub();

    const handleRedeem = async (offerId: string) => {
        const success = await redeemOffer(offerId);
        if (success) {
            // Refresh balance after successful redemption
            balance.refetch();
        }
    };

    if (isLoadingOffers) {
        return (
            <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {[1, 2, 3].map((i) => (
                        <Card key={i} className="h-[300px] overflow-hidden rounded-2xl border-border/80">
                            <CardHeader>
                                <Skeleton className="h-4 w-[250px]" />
                                <Skeleton className="h-4 w-[200px]" />
                            </CardHeader>
                            <CardContent>
                                <Skeleton className="h-[100px] w-full" />
                            </CardContent>
                        </Card>
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {error ? (
                <Alert variant="destructive" className="border-destructive/30">
                    <AlertTitle>Não foi possível carregar as ofertas</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                    <Button variant="outline" size="sm" onClick={refreshOffers} className="mt-3">Tentar novamente</Button>
                </Alert>
            ) : offers.length === 0 ? (
                <Card className="border-border/80 shadow-surface">
                    <CardContent className="flex flex-col items-center py-10 text-center">
                        <span className="mb-3 flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                            <Gift className="size-5" />
                        </span>
                        <p className="font-medium text-foreground">Nenhuma oferta disponível no momento</p>
                        <p className="mt-1 text-sm text-muted-foreground">As ofertas novas aparecerão aqui.</p>
                    </CardContent>
                </Card>
            ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {offers.map((offer) => (
                        <OfferCard
                            key={offer.id}
                            offer={offer}
                            onRedeem={handleRedeem}
                            isRedeeming={isRedeeming}
                            userBalance={balance.balance?.balance || 0}
                            userRedemptionCount={redemptionCounts.get(offer.id) || 0}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
