import { OfferModel } from '@/backend/club/models/offer.model';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Loader2, CheckCircle, ExternalLink } from 'lucide-react';
import Image from 'next/image';
import { formatBRL } from '@/frontend/telemetry-kit';
import { formatOfferDay } from '@/frontend/club/lib/offer-date';

const brl = (value: number) => formatBRL(value, { cents: true });

interface OfferCardProps {
    offer: OfferModel;
    onRedeem: (offerId: string) => Promise<void>;
    isRedeeming: boolean;
    userBalance: number;
    /** How many times the current user has redeemed this offer */
    userRedemptionCount: number;
}

export function OfferCard({ offer, onRedeem, isRedeeming, userBalance, userRedemptionCount }: OfferCardProps) {
    const maxRedemptions = offer.maxRedemptionsPerClient;
    const remaining = maxRedemptions - userRedemptionCount;
    const hasReachedMax = remaining <= 0;
    const hasSufficientBalance = userBalance >= offer.cost;
    const canRedeem = hasSufficientBalance && !hasReachedMax;
    const { originalPrice, promoPrice } = offer;
    const hasPromo = promoPrice != null && originalPrice != null && originalPrice > 0 && promoPrice < originalPrice;
    const percentOff = hasPromo ? Math.round((1 - promoPrice / originalPrice) * 100) : 0;
    const validTo = offer.validTo ? formatOfferDay(offer.validTo) : null;

    const getButtonContent = () => {
        if (isRedeeming) {
            return (
                <>
            <Loader2 className="mr-2 size-4 animate-spin" />
                    Resgatando...
                </>
            );
        }

        // User reached max redemptions
        if (hasReachedMax) {
            return (
                <>
                    <CheckCircle className="mr-2 size-4" />
                    {maxRedemptions === 1 ? 'Oferta Resgatada' : `Limite atingido (${maxRedemptions}/${maxRedemptions})`}
                </>
            );
        }

        // Insufficient balance
        if (!hasSufficientBalance) {
            return "Saldo Insuficiente";
        }

        // User can redeem
        if (maxRedemptions === 1) {
            return "Resgatar Voucher";
        }

        // maxRedemptions > 1
        if (userRedemptionCount === 0) {
            return "Resgatar Voucher";
        }

        // userRedemptionCount > 0 but not at max
        return `Resgatar (${remaining} restante${remaining > 1 ? 's' : ''})`;
    };

    const getButtonVariant = () => {
        if (hasReachedMax) return "secondary";
        if (canRedeem) return "default";
        return "outline";
    };

    return (
        <Card className={`flex h-full flex-col overflow-hidden rounded-2xl border-border/80 shadow-surface transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 ${hasReachedMax ? 'opacity-70' : ''}`}>
            {offer.imageUrl && (
                <div className="relative h-44 w-full bg-muted sm:h-48">
                    <Image
                        src={offer.imageUrl}
                        alt={offer.title}
                        fill
                        className="object-cover"
                    />
                    {hasReachedMax && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                            <Badge className="bg-green-600 text-white text-sm py-1 px-3">
                                <CheckCircle className="size-4 mr-1" />
                                {maxRedemptions === 1 ? 'Resgatado' : `${userRedemptionCount}x Resgatado`}
                            </Badge>
                        </div>
                    )}
                </div>
            )}
            <CardHeader>
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <CardTitle className="line-clamp-2 text-base leading-snug sm:text-lg">{offer.title}</CardTitle>
                        <CardDescription>{offer.partner}</CardDescription>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                        {offer.discount && (
                            <Badge variant="secondary">{offer.discount}</Badge>
                        )}
                        {maxRedemptions > 1 && (
                            <span className="text-xs text-muted-foreground">
                                {userRedemptionCount}/{maxRedemptions} resgates
                            </span>
                        )}
                    </div>
                </div>
            </CardHeader>
            <CardContent className="flex-grow space-y-3">
                {offer.description && (
                    <p className="text-sm text-muted-foreground line-clamp-3">{offer.description}</p>
                )}
                {hasPromo ? (
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <span className="text-sm text-muted-foreground">
                            De <span className="line-through">{brl(originalPrice)}</span> por
                        </span>
                        <span className="text-lg font-semibold text-foreground">{brl(promoPrice)}</span>
                        <Badge className="bg-success/15 text-success hover:bg-success/20">-{percentOff}%</Badge>
                    </div>
                ) : (promoPrice ?? originalPrice) != null && (
                    <p className="text-lg font-semibold">{brl((promoPrice ?? originalPrice)!)}</p>
                )}
                <div className="flex items-center gap-2">
                    <span className="font-bold text-xl">{offer.cost}</span>
                    <span className="text-sm text-muted-foreground">Solo Coins</span>
                </div>
                {validTo && <p className="text-xs text-muted-foreground">Válida até {validTo}</p>}
            </CardContent>
            <CardFooter className="flex flex-col gap-2">
                {offer.externalUrl && (
                    <Button asChild variant="outline" className="w-full">
                        <a href={offer.externalUrl} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="mr-2 h-4 w-4" />
                            Ver produto
                        </a>
                    </Button>
                )}
                <Button
                    className="w-full"
                    onClick={() => onRedeem(offer.id)}
                    disabled={isRedeeming || !canRedeem}
                    variant={getButtonVariant()}
                >
                    {getButtonContent()}
                </Button>
            </CardFooter>
        </Card>
    );
}
