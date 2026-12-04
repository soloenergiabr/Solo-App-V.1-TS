'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthenticatedApi } from '@/frontend/auth/hooks/useAuthenticatedApi';
import { Button } from '@/components/ui/button';
import { BillPdfButton } from '@/frontend/economia/components/bill-pdf-button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Loader2, CheckCircle2, XCircle, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { useState } from 'react';

type PendingBill = {
    id: string;
    clientId: string;
    clientName: string;
    consumerUnitId: string;
    consumerUnitName: string | null;
    consumerUnitNumber: string | null;
    referenceMonth: number;
    referenceYear: number;
    totalBillValue: number | null;
    totalAmount: number | null;
    billFileUrl: string | null;
    status: string | null;
    createdAt: string;
};

type PendingGeneration = {
    type: 'generation';
    id: string;
    clientId: string;
    clientName: string;
    plantId: string | null;
    plantName: string | null;
    power: number;
    energy: number;
    generationUnitType: string;
    timestamp: string;
    source: string | null;
    createdAt: string;
};

type PendingItem = PendingBill | PendingGeneration;

type ApiEnvelope<T> = {
    success: boolean;
    data: T;
    message?: string;
};

async function unwrapMutation<T>(request: Promise<{ data: ApiEnvelope<T> }>): Promise<T> {
    const response = await request;
    if (!response.data.success) {
        throw new Error(response.data.message || 'Operação não concluída');
    }
    return response.data.data;
}

function currency(value: number | null): string {
    if (value === null || value === undefined) return '-';
    return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function monthYear(month: number, year: number): string {
    return `${String(month).padStart(2, '0')}/${year}`;
}

function useAdminPendingBills() {
    const api = useAuthenticatedApi();

    return useQuery({
        queryKey: ['admin-energy-bills', 'pending-review', 'bills'],
        queryFn: async () => {
            const response = await api.get<ApiEnvelope<PendingItem[]>>('/admin/energy-bills/pending-review');
            return response.data.data.filter(
                (item): item is PendingBill => 'referenceMonth' in item,
            );
        },
        enabled: api.isAuthenticated,
    });
}

function useConfirmOrRejectBill() {
    const api = useAuthenticatedApi();
    const queryClient = useQueryClient();

    const invalidate = () => {
        void queryClient.invalidateQueries({ queryKey: ['admin-energy-bills', 'pending-review'] });
    };

    const confirm = useMutation({
        mutationFn: async (billId: string) =>
            unwrapMutation(api.patch(`/admin/energy-bills/pending-review/${billId}`, { action: 'confirm' })),
        onSuccess: () => {
            toast.success('Fatura confirmada com sucesso');
            invalidate();
        },
        onError: (error: unknown) => {
            const message = error instanceof Error ? error.message : 'Erro ao confirmar fatura';
            toast.error(message);
        },
    });

    const reject = useMutation({
        mutationFn: async (billId: string) =>
            unwrapMutation(api.patch(`/admin/energy-bills/pending-review/${billId}`, { action: 'reject' })),
        onSuccess: () => {
            toast.success('Fatura rejeitada');
            invalidate();
        },
        onError: (error: unknown) => {
            const message = error instanceof Error ? error.message : 'Erro ao rejeitar fatura';
            toast.error(message);
        },
    });

    return { confirm, reject };
}

function useAdminPendingGenerations() {
    const api = useAuthenticatedApi();

    return useQuery({
        queryKey: ['admin-energy-bills', 'pending-review', 'generations'],
        queryFn: async () => {
            const response = await api.get<ApiEnvelope<PendingItem[]>>('/admin/energy-bills/pending-review');
            return response.data.data.filter((item): item is PendingGeneration => 'type' in item && item.type === 'generation');
        },
        enabled: api.isAuthenticated,
    });
}

function useApproveOrRejectGeneration() {
    const api = useAuthenticatedApi();
    const queryClient = useQueryClient();

    const invalidate = () => {
        void queryClient.invalidateQueries({ queryKey: ['admin-energy-bills', 'pending-review'] });
    };

    const approve = useMutation({
        mutationFn: async (params: { clientId: string; unitId: string }) =>
            unwrapMutation(
                api.patch(`/admin/clients/${params.clientId}/generation/${params.unitId}`, { action: 'approve' }),
            ),
        onSuccess: () => {
            toast.success('Geração manual aprovada com sucesso');
            invalidate();
        },
        onError: (error: unknown) => {
            const message = error instanceof Error ? error.message : 'Erro ao aprovar geração';
            toast.error(message);
        },
    });

    const reject = useMutation({
        mutationFn: async (params: { clientId: string; unitId: string }) =>
            unwrapMutation(
                api.patch(`/admin/clients/${params.clientId}/generation/${params.unitId}`, { action: 'reject' }),
            ),
        onSuccess: () => {
            toast.success('Geração manual rejeitada');
            invalidate();
        },
        onError: (error: unknown) => {
            const message = error instanceof Error ? error.message : 'Erro ao rejeitar geração';
            toast.error(message);
        },
    });

    return { approve, reject };
}

export function BillValidationQueue() {
    const { data: bills, isLoading, isError, error } = useAdminPendingBills();
    const { data: generations, isLoading: genLoading, isError: genError, error: genErrorObj } =
        useAdminPendingGenerations();
    const { confirm, reject } = useConfirmOrRejectBill();
    const { approve, reject: rejectGeneration } = useApproveOrRejectGeneration();
    const [processingId, setProcessingId] = useState<string | null>(null);

    const handleConfirm = async (billId: string) => {
        setProcessingId(billId);
        try {
            await confirm.mutateAsync(billId);
        } finally {
            setProcessingId(null);
        }
    };

    const handleReject = async (billId: string) => {
        setProcessingId(billId);
        try {
            await reject.mutateAsync(billId);
        } finally {
            setProcessingId(null);
        }
    };

    const handleApproveGeneration = async (clientId: string, unitId: string) => {
        setProcessingId(`gen-${unitId}`);
        try {
            await approve.mutateAsync({ clientId, unitId });
        } finally {
            setProcessingId(null);
        }
    };

    const handleRejectGeneration = async (clientId: string, unitId: string) => {
        setProcessingId(`gen-${unitId}`);
        try {
            await rejectGeneration.mutateAsync({ clientId, unitId });
        } finally {
            setProcessingId(null);
        }
    };

    const isProcessing = (id: string) => processingId === id;

    const hasGenData = generations && generations.length > 0;
    const hasBillData = bills && bills.length > 0;

    return (
        <>
            <Card className="overflow-hidden">
                <CardHeader>
                    <CardTitle>Faturas pendentes de revisao</CardTitle>
                    <CardDescription>
                        Faturas enviadas por clientes aguardando confirmação ou rejeição.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    {isLoading && (
                        <div className="space-y-3 p-4">
                            {Array.from({ length: 3 }, (_, i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-muted" />)}
                        </div>
                    )}

                    {isError && (
                        <div className="flex min-h-52 flex-col items-center justify-center text-center">
                            <XCircle className="mb-3 h-9 w-9 text-destructive" />
                            <p className="font-medium text-destructive">Erro ao carregar faturas</p>
                            <p className="mt-1 max-w-md text-sm text-muted-foreground">
                                {error instanceof Error ? error.message : 'Não foi possível carregar as faturas pendentes.'}
                            </p>
                        </div>
                    )}

                    {!isLoading && !isError && !hasBillData && (
                        <div className="flex min-h-52 flex-col items-center justify-center rounded-xl border border-dashed bg-muted/15 text-center">
                            <FileText className="mb-3 h-9 w-9 text-muted-foreground" />
                            <p className="font-medium">Nenhuma fatura pendente</p>
                            <p className="mt-1 max-w-md text-sm text-muted-foreground">
                                Todas as faturas enviadas foram revisadas.
                            </p>
                        </div>
                    )}

                    {!isLoading && !isError && hasBillData && (
                        <div className="overflow-x-auto">
                        <Table className="min-w-[900px]">
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Cliente</TableHead>
                                    <TableHead>Unidade</TableHead>
                                    <TableHead>Referência</TableHead>
                                    <TableHead>Valor</TableHead>
                                    <TableHead>Enviada em</TableHead>
                                    <TableHead className="text-right">Ações</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {bills!.map(bill => (
                                    <TableRow key={bill.id}>
                                        <TableCell className="font-medium">{bill.clientName}</TableCell>
                                        <TableCell>
                                            {bill.consumerUnitName || bill.consumerUnitNumber || '-'}
                                        </TableCell>
                                        <TableCell>{monthYear(bill.referenceMonth, bill.referenceYear)}</TableCell>
                                        <TableCell>
                                            {currency(bill.totalBillValue ?? bill.totalAmount)}
                                        </TableCell>
                                        <TableCell className="text-sm text-muted-foreground">
                                            {new Date(bill.createdAt).toLocaleDateString('pt-BR')}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <div className="flex justify-end gap-2">
                                                {bill.billFileUrl && (
                                                    <BillPdfButton billId={bill.id} variant="outline" size="sm">
                                                        PDF
                                                    </BillPdfButton>
                                                )}
                                                <Button
                                                    variant="default"
                                                    size="sm"
                                                    onClick={() => handleConfirm(bill.id)}
                                                    disabled={isProcessing(bill.id)}
                                                >
                                                    {isProcessing(bill.id) ? (
                                                        <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                                                    ) : (
                                                        <CheckCircle2 className="mr-1 h-4 w-4" />
                                                    )}
                                                    Confirmar
                                                </Button>
                                                <Button
                                                    variant="destructive"
                                                    size="sm"
                                                    onClick={() => handleReject(bill.id)}
                                                    disabled={isProcessing(bill.id)}
                                                >
                                                    {isProcessing(bill.id) ? (
                                                        <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                                                    ) : (
                                                        <XCircle className="mr-1 h-4 w-4" />
                                                    )}
                                                    Rejeitar
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                        </div>
                    )}
                </CardContent>
            </Card>

            <Card className="mt-6 overflow-hidden">
                <CardHeader>
                    <CardTitle>Gerações manuais pendentes</CardTitle>
                    <CardDescription>
                        Registros de geração inseridos manualmente aguardando aprovação ou rejeição.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    {genLoading && (
                        <div className="space-y-3 p-4">
                            {Array.from({ length: 3 }, (_, i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-muted" />)}
                        </div>
                    )}

                    {genError && (
                        <div className="flex min-h-52 flex-col items-center justify-center text-center">
                            <XCircle className="mb-3 h-9 w-9 text-destructive" />
                            <p className="font-medium text-destructive">Erro ao carregar gerações</p>
                            <p className="mt-1 max-w-md text-sm text-muted-foreground">
                                {genErrorObj instanceof Error
                                    ? genErrorObj.message
                                    : 'Não foi possível carregar as gerações pendentes.'}
                            </p>
                        </div>
                    )}

                    {!genLoading && !genError && !hasGenData && (
                        <div className="flex min-h-52 flex-col items-center justify-center rounded-xl border border-dashed bg-muted/15 text-center">
                            <FileText className="mb-3 h-9 w-9 text-muted-foreground" />
                            <p className="font-medium">Nenhuma geração pendente</p>
                            <p className="mt-1 max-w-md text-sm text-muted-foreground">
                                Todas as gerações manuais foram revisadas.
                            </p>
                        </div>
                    )}

                    {!genLoading && !genError && hasGenData && (
                        <div className="overflow-x-auto">
                        <Table className="min-w-[900px]">
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Cliente</TableHead>
                                    <TableHead>Plant</TableHead>
                                    <TableHead>Potência</TableHead>
                                    <TableHead>Energia</TableHead>
                                    <TableHead>Registrada em</TableHead>
                                    <TableHead className="text-right">Ações</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {generations!.map(gen => {
                                    const processingKey = `gen-${gen.id}`;
                                    return (
                                        <TableRow key={gen.id}>
                                            <TableCell className="font-medium">{gen.clientName}</TableCell>
                                            <TableCell>{gen.plantName || '-'}</TableCell>
                                            <TableCell>{gen.power.toLocaleString('pt-BR')} W</TableCell>
                                            <TableCell>{gen.energy.toLocaleString('pt-BR')} kWh</TableCell>
                                            <TableCell className="text-sm text-muted-foreground">
                                                {new Date(gen.createdAt).toLocaleDateString('pt-BR')}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <div className="flex justify-end gap-2">
                                                    <Button
                                                        variant="default"
                                                        size="sm"
                                                        onClick={() => handleApproveGeneration(gen.clientId, gen.id)}
                                                        disabled={isProcessing(processingKey)}
                                                    >
                                                        {isProcessing(processingKey) ? (
                                                            <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                                                        ) : (
                                                            <CheckCircle2 className="mr-1 h-4 w-4" />
                                                        )}
                                                        Aprovar
                                                    </Button>
                                                    <Button
                                                        variant="destructive"
                                                        size="sm"
                                                        onClick={() => handleRejectGeneration(gen.clientId, gen.id)}
                                                        disabled={isProcessing(processingKey)}
                                                    >
                                                        {isProcessing(processingKey) ? (
                                                            <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                                                        ) : (
                                                            <XCircle className="mr-1 h-4 w-4" />
                                                        )}
                                                        Rejeitar
                                                    </Button>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                        </div>
                    )}
                </CardContent>
            </Card>
        </>
    );
}
