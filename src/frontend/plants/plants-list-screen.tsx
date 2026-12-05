'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuthenticatedApi } from '@/frontend/auth/hooks/useAuthenticatedApi';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageEmpty, PageHeader, PageLayout } from '@/components/ui/page-layout';
import { Skeleton } from '@/components/ui/skeleton';
import { AlertCircle, Plus, RefreshCw, Settings2, Zap } from 'lucide-react';

type Plant = {
    id: string;
    name: string | null;
    installedPowerKw: number | string | null;
    city: string | null;
    state: string | null;
    validationStatus: string;
    rejectionReason: string | null;
    _count?: { inverters: number; consumerUnits: number };
};

const statusLabel: Record<string, string> = {
    confirmed: 'Aprovada',
    rejected: 'Precisa de ajustes',
};

export function PlantsListScreen() {
    const { axiosInstance, isAuthenticated } = useAuthenticatedApi();
    const [plants, setPlants] = useState<Plant[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const loadPlants = useCallback(async () => {
        if (!isAuthenticated) return;
        setIsLoading(true);
        setError(null);
        try {
            const response = await axiosInstance.get('/client/plants');
            if (!response.data?.success) throw new Error(response.data?.message ?? 'Não foi possível carregar suas usinas.');
            setPlants(response.data.data ?? []);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Não foi possível carregar suas usinas.');
        } finally {
            setIsLoading(false);
        }
    }, [axiosInstance, isAuthenticated]);

    useEffect(() => {
        void loadPlants();
    }, [loadPlants]);

    const addPlantButton = (
        <Button asChild>
            <Link href="/plants/wizard"><Plus className="mr-2 size-4" />Adicionar usina</Link>
        </Button>
    );

    return (
        <PageLayout
            header={
                <PageHeader
                    title="Minhas Usinas"
                    subtitle="Consulte suas usinas, unidades consumidoras e status de cadastro."
                    actions={addPlantButton}
                />
            }
        >
            {isLoading ? (
                <div className="space-y-3" aria-label="Carregando usinas">
                    <Skeleton className="h-36 w-full rounded-2xl" />
                    <Skeleton className="h-36 w-full rounded-2xl" />
                </div>
            ) : error ? (
                <Alert variant="destructive">
                    <AlertCircle className="size-4" />
                    <AlertTitle>Não foi possível carregar suas usinas</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                    <Button variant="outline" size="sm" onClick={() => void loadPlants()} className="mt-3">
                        <RefreshCw className="mr-2 size-4" />Tentar novamente
                    </Button>
                </Alert>
            ) : plants.length === 0 ? (
                <PageEmpty
                    title="Nenhuma usina cadastrada"
                    description="Adicione sua usina para acompanhar a geração e configurar o rateio dos créditos."
                    action={addPlantButton}
                />
            ) : (
                <div className="space-y-4">
                    <div className="grid gap-3 lg:grid-cols-2">
                        {plants.map((plant) => {
                            const location = [plant.city, plant.state].filter(Boolean).join(' / ');
                            return (
                                <Card key={plant.id} className="border-border/80 shadow-surface">
                                    <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
                                        <div className="min-w-0">
                                            <CardTitle className="flex items-center gap-2 text-lg">
                                                <Zap className="size-4 shrink-0 text-energy" />
                                                <span className="truncate">{plant.name || 'Usina sem nome'}</span>
                                            </CardTitle>
                                            <CardDescription className="mt-1">
                                                {location || 'Localização não informada'}
                                            </CardDescription>
                                        </div>
                                        <Badge variant={plant.validationStatus === 'rejected' ? 'destructive' : 'secondary'}>
                                            {statusLabel[plant.validationStatus] ?? 'Em análise'}
                                        </Badge>
                                    </CardHeader>
                                    <CardContent className="space-y-4">
                                        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
                                            {plant.installedPowerKw != null && Number(plant.installedPowerKw) > 0 && (
                                                <span>{Number(plant.installedPowerKw).toLocaleString('pt-BR')} kW instalados</span>
                                            )}
                                            <span>{plant._count?.inverters ?? 0} inversores</span>
                                            <span>{plant._count?.consumerUnits ?? 0} unidades consumidoras</span>
                                        </div>
                                        {plant.validationStatus === 'rejected' && plant.rejectionReason && (
                                            <p className="text-sm text-destructive">{plant.rejectionReason}</p>
                                        )}
                                        <Button asChild variant="outline" size="sm">
                                            <Link href="/consumo?tab=rateio">
                                                <Settings2 className="mr-2 size-4" />Configurar rateio
                                            </Link>
                                        </Button>
                                    </CardContent>
                                </Card>
                            );
                        })}
                    </div>
                    <div className="rounded-xl border border-border/70 bg-muted/20 p-4 text-sm text-muted-foreground">
                        Próximo passo: configure como os créditos de energia serão distribuídos entre suas unidades.
                        <Button asChild variant="link" className="ml-1 h-auto p-0">
                            <Link href="/consumo?tab=rateio">Acessar rateio</Link>
                        </Button>
                    </div>
                </div>
            )}
        </PageLayout>
    );
}
