'use client';

import { Card, CardContent } from '@/components/ui/card';
import { withAuth } from '@/frontend/auth/contexts/auth-context';
import { useAuthContext } from '@/frontend/auth/contexts/auth-context';
import { useInverters } from '@/frontend/generation/hooks/useInverters';
import { useState } from 'react';
import { PageLayout, PageHeader, PageEmpty } from '@/components/ui/page-layout';
import { Skeleton } from '@/components/ui/skeleton';
import { Server } from 'lucide-react';

function DashboardPage() {
    const { user } = useAuthContext();
    const { inverters, isLoading, error, createInverter } = useInverters();
    const [showCreateForm, setShowCreateForm] = useState(false);
    const [newInverter, setNewInverter] = useState({
        provider: 'solis',
        providerId: '',
        providerApiKey: '',
    });

    const handleCreateInverter = async (e: React.FormEvent) => {
        e.preventDefault();
        const result = await createInverter(newInverter);

        if (result.success) {
            setShowCreateForm(false);
            setNewInverter({ provider: 'solis', providerId: '', providerApiKey: '' });
        }
    };

    return (
        <PageLayout
            header={
                <PageHeader
                    title="Meu Perfil"
                    subtitle="Gerencie suas informações e inversores"
                />
            }
        >
            <div className="space-y-6">
                {/* User Info Card */}
                <Card className="border-border/80 shadow-surface">
                    <CardContent className="p-5 sm:p-6">
                        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                            Informações do Usuário
                        </p>
                        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="rounded-xl border border-border/70 bg-muted/30 p-4">
                                <span className="text-xs font-medium text-muted-foreground">Nome</span>
                                <p className="mt-1 font-medium text-foreground">{user?.name}</p>
                            </div>
                            <div className="rounded-xl border border-border/70 bg-muted/30 p-4">
                                <span className="text-xs font-medium text-muted-foreground">E-mail</span>
                                <p className="mt-1 break-all font-medium text-foreground">{user?.email}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* Inverters Section */}
                <Card className="overflow-hidden border-border/80 shadow-surface">
                    <div className="p-5 sm:p-6">
                        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                            <h3 className="font-display text-xl font-semibold text-foreground">
                                Seus Inversores
                            </h3>
                                <p className="mt-1 text-sm text-muted-foreground">Acompanhe os equipamentos conectados à sua conta.</p>
                            </div>
                            <button
                                onClick={() => setShowCreateForm(!showCreateForm)}
                                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-glow-sm transition-colors hover:bg-primary/90"
                            >
                                {showCreateForm ? 'Cancelar' : 'Adicionar Inversor'}
                            </button>
                        </div>

                        {/* Create Form */}
                        {showCreateForm && (
                            <form onSubmit={handleCreateInverter} className="mb-6 space-y-4 rounded-2xl border border-border/70 bg-muted/30 p-4 sm:p-5">
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                    <div>
                                        <label className="block text-sm font-medium text-foreground">
                                            Fabricante
                                        </label>
                                        <select
                                            value={newInverter.provider}
                                            onChange={(e) => setNewInverter(prev => ({ ...prev, provider: e.target.value }))}
                                            className="mt-1 block min-h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        >
                                            <option value="solis">Solis</option>
                                            <option value="solplanet">SolPlanet</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-foreground">
                                            Identificador do inversor
                                        </label>
                                        <input
                                            type="text"
                                            value={newInverter.providerId}
                                            onChange={(e) => setNewInverter(prev => ({ ...prev, providerId: e.target.value }))}
                                            className="mt-1 block min-h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            required
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-foreground">
                                            Chave de acesso
                                        </label>
                                        <input
                                            type="text"
                                            value={newInverter.providerApiKey}
                                            onChange={(e) => setNewInverter(prev => ({ ...prev, providerApiKey: e.target.value }))}
                                            className="mt-1 block min-h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        />
                                    </div>
                                </div>
                                <div className="mt-4">
                                    <button
                                        type="submit"
                                        disabled={isLoading}
                                        className="inline-flex min-h-10 items-center justify-center rounded-lg bg-success px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-success/90 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        {isLoading ? 'Criando...' : 'Criar Inversor'}
                                    </button>
                                </div>
                            </form>
                        )}

                        {/* Error Display */}
                        {error && (
                            <div role="alert" className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                                {error}
                            </div>
                        )}

                        {/* Loading State */}
                        {isLoading && (
                            <div className="space-y-3 py-2" aria-label="Carregando inversores">
                                <Skeleton className="h-16 w-full rounded-xl" />
                                <Skeleton className="h-16 w-full rounded-xl" />
                            </div>
                        )}

                        {/* Inverters List */}
                        {!isLoading && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                {inverters.length === 0 ? (
                                    <div className="col-span-full">
                                        <PageEmpty
                                            icon={<Server className="h-8 w-8 text-muted-foreground" />}
                                            title="Nenhum inversor encontrado"
                                            description="Adicione seu primeiro inversor para começar a monitorar sua geração."
                                        />
                                    </div>
                                ) : (
                                    inverters.map((inverter) => (
                                        <div key={inverter.id} className="rounded-xl border border-border/80 bg-card p-4 transition-colors hover:border-primary/30">
                                            <h4 className="mb-3 font-semibold text-foreground">
                                                {inverter.provider.toUpperCase()}
                                            </h4>
                                            <p className="text-sm text-muted-foreground mb-1">
                                                <span className="font-medium">ID:</span> {inverter.providerId}
                                            </p>
                                            {inverter.lastSuccessfulSyncAt && (
                                                <p className="text-sm text-muted-foreground mb-1">
                                                    <span className="font-medium">Última sincronização:</span>{' '}
                                                    {new Date(inverter.lastSuccessfulSyncAt).toLocaleDateString('pt-BR')}
                                                </p>
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>
                        )}
                    </div>
                </Card>
            </div>
        </PageLayout>
    );
}

export default withAuth(DashboardPage);
