'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { PageLayout, PageHeader } from '@/components/ui/page-layout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuthenticatedApi } from '@/frontend/auth/hooks/useAuthenticatedApi';
import { Ticket, CheckCircle, Clock, AlertCircle, Copy, Check } from 'lucide-react';
import { toast } from 'sonner';
import Image from 'next/image';
import { ClubSectionNav } from '@/frontend/club/club-section-nav';

interface Redemption {
    id: string;
    redemptionCode: string;
    status: 'pending' | 'used' | 'expired';
    redeemedAt: string;
    usedAt?: string;
    offer?: {
        title: string;
        partner: string;
        description: string;
        imageUrl?: string;
    };
}

export default function VouchersPage() {
    const api = useAuthenticatedApi();
    const [redemptions, setRedemptions] = useState<Redemption[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [copiedCode, setCopiedCode] = useState<string | null>(null);

    useEffect(() => {
        fetchRedemptions();
        // api helper identity changes on render; fetch once on mount like the original screen.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const fetchRedemptions = async () => {
        setIsLoading(true);
        setError(null);
        try {
            const response = await api.get('/club/redemptions');
            if (response.data.success) {
                setRedemptions(response.data.data);
            }
        } catch (error) {
            console.error('Error fetching redemptions:', error);
            setError('Não foi possível carregar seus vouchers. Tente novamente.');
            toast.error('Erro ao carregar vouchers');
        } finally {
            setIsLoading(false);
        }
    };

    const handleCopyCode = async (code: string) => {
        try {
            await navigator.clipboard.writeText(code);
            setCopiedCode(code);
            toast.success('Código copiado!');
            setTimeout(() => setCopiedCode(null), 2000);
        } catch {
            toast.error('Erro ao copiar código');
        }
    };

    const getStatusBadge = (status: Redemption['status']) => {
        switch (status) {
            case 'pending':
                return (
                    <Badge className="bg-warning/15 text-warning hover:bg-warning/20">
                        <Clock className="size-3 mr-1" />
                        Pendente
                    </Badge>
                );
            case 'used':
                return (
                    <Badge className="bg-success/15 text-success hover:bg-success/20">
                        <CheckCircle className="size-3 mr-1" />
                        Usado
                    </Badge>
                );
            case 'expired':
                return (
                    <Badge variant="destructive">
                        <AlertCircle className="size-3 mr-1" />
                        Expirado
                    </Badge>
                );
        }
    };

    if (isLoading) {
        return (
            <PageLayout header={<PageHeader title="Meus Vouchers" subtitle="Acompanhe seus vouchers resgatados" />}>
                <div className="mb-4">
                    <ClubSectionNav />
                </div>
                <div className="space-y-3" aria-label="Carregando vouchers">
                    {[...Array(3)].map((_, index) => (
                        <Skeleton key={index} className="h-32 w-full rounded-2xl" />
                    ))}
                </div>
            </PageLayout>
        );
    }

    return (
        <PageLayout
            header={
                <PageHeader
                    title="Meus Vouchers"
                    subtitle="Acompanhe seus vouchers resgatados"
                />
            }
        >
            <div className="space-y-4">
                <ClubSectionNav />
                {error ? (
                    <Alert variant="destructive" className="border-destructive/30">
                        <AlertCircle className="size-4" />
                        <AlertTitle>Não foi possível mostrar seus vouchers</AlertTitle>
                        <AlertDescription>{error}</AlertDescription>
                        <Button variant="outline" size="sm" onClick={fetchRedemptions} className="mt-3">
                            Tentar novamente
                        </Button>
                    </Alert>
                ) : redemptions.length === 0 ? (
                    <Card className="border-border/80 shadow-surface">
                        <CardContent className="flex flex-col items-center py-12 text-center">
                            <span className="mb-4 flex size-14 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10">
                                <Ticket className="size-6 text-primary" />
                            </span>
                            <p className="font-display text-lg font-semibold text-foreground">
                                Você ainda não resgatou nenhuma oferta
                            </p>
                            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                                Acesse o Clube Solo para ver as ofertas disponíveis
                            </p>
                            <Button asChild className="mt-5">
                                <Link href="/club">Ver ofertas do Clube Solo</Link>
                            </Button>
                        </CardContent>
                    </Card>
                ) : (
                    redemptions.map((redemption) => (
                        <Card key={redemption.id} className={`overflow-hidden border-border/80 shadow-surface ${
                            redemption.status === 'used'
                                ? 'opacity-70'
                                : redemption.status === 'expired'
                                    ? 'border-destructive/30 opacity-70'
                                    : ''
                        }`}>
                            <CardContent className="p-4 sm:p-5">
                                <div className="flex flex-col gap-4 sm:flex-row">
                                    {/* Image */}
                                    {redemption.offer?.imageUrl && (
                                        <div className="relative size-20 shrink-0 overflow-hidden rounded-xl sm:size-24">
                                            <Image
                                                src={redemption.offer.imageUrl}
                                                alt={redemption.offer.title}
                                                fill
                                                className="object-cover"
                                            />
                                        </div>
                                    )}

                                    {/* Info */}
                                    <div className="flex-1 min-w-0">
                                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                                            {/* min-w-0: sem ele o título não trunca e empurra o badge para fora do card. */}
                                            <div className="min-w-0">
                                                <h3 className="truncate font-semibold text-foreground">
                                                    {redemption.offer?.title ?? 'Oferta do Clube Solo'}
                                                </h3>
                                                <p className="text-sm text-muted-foreground">
                                                    {redemption.offer?.partner}
                                                </p>
                                            </div>
                                            {getStatusBadge(redemption.status)}
                                        </div>

                                        {/* Redemption Code - Prominent */}
                                        {redemption.status === 'pending' && (
                                            <div className="mt-3 rounded-xl border border-primary/20 bg-primary/5 p-3 sm:p-4">
                                                <p className="text-xs text-muted-foreground mb-1">
                                                    Código do voucher:
                                                </p>
                                                <div className="flex items-center gap-2">
                                                    <span className="break-all font-mono text-xl font-semibold tracking-[0.12em] text-primary sm:text-2xl">
                                                        {redemption.redemptionCode}
                                                    </span>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="size-9 shrink-0"
                                                        onClick={() => handleCopyCode(redemption.redemptionCode)}
                                                    >
                                                        {copiedCode === redemption.redemptionCode ? (
                                                            <Check className="size-4 text-success" />
                                                        ) : (
                                                            <Copy className="size-4" />
                                                        )}
                                                    </Button>
                                                </div>
                                                <p className="text-xs text-muted-foreground mt-2">
                                                    Mostre este código ao parceiro para validar
                                                </p>
                                            </div>
                                        )}

                                        <p className="text-xs text-muted-foreground mt-2">
                                            Resgatado em {new Date(redemption.redeemedAt).toLocaleDateString('pt-BR')}
                                            {redemption.usedAt && (
                                                <> • Usado em {new Date(redemption.usedAt).toLocaleDateString('pt-BR')}</>
                                            )}
                                        </p>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    ))
                )}
            </div>
        </PageLayout>
    );
}
