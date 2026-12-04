'use client';

import { useMutation } from '@tanstack/react-query';
import { useAuthenticatedApi } from '@/frontend/auth/hooks/useAuthenticatedApi';
import { PageHeader, PageLayout } from '@/components/ui/page-layout';
import { withAuth } from '@/frontend/auth/contexts/auth-context';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { Card, CardContent } from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, CheckCircle2, XCircle, ClipboardCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useState } from 'react';
import { ApprovalItem, useAdminApprovals, useInvalidateAdminApprovals } from '@/frontend/admin/hooks/use-admin-approvals';

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

function useApprovals() {
    return useAdminApprovals();
}

function useApproveItem() {
    const api = useAuthenticatedApi();
    const invalidate = useInvalidateAdminApprovals();

    return useMutation({
        mutationFn: async (item: ApprovalItem) => {
            if (item.type === 'plant') {
                return api.patch(`/admin/clients/${item.clientId}/plants/${item.id}`, {
                    validationStatus: 'confirmed',
                });
            }
            return api.patch(`/admin/clients/${item.clientId}/consumer-units/${item.id}`, {
                validationStatus: 'confirmed',
            });
        },
        onSuccess: () => {
            toast.success('Item aprovado com sucesso');
            void invalidate();
        },
        onError: (error: unknown) => {
            const message = error instanceof Error ? error.message : 'Erro ao aprovar item';
            toast.error(message);
        },
    });
}

function useRejectItem() {
    const api = useAuthenticatedApi();
    const invalidate = useInvalidateAdminApprovals();

    return useMutation({
        mutationFn: async ({ item, reason }: { item: ApprovalItem; reason?: string }) => {
            const body: { validationStatus: string; rejectionReason?: string } = {
                validationStatus: 'rejected',
            };
            if (reason && reason.trim()) {
                body.rejectionReason = reason.trim();
            }

            if (item.type === 'plant') {
                return api.patch(`/admin/clients/${item.clientId}/plants/${item.id}`, body);
            }
            return api.patch(`/admin/clients/${item.clientId}/consumer-units/${item.id}`, body);
        },
        onSuccess: () => {
            toast.success('Item rejeitado');
            void invalidate();
        },
        onError: (error: unknown) => {
            const message = error instanceof Error ? error.message : 'Erro ao rejeitar item';
            toast.error(message);
        },
    });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });
}

function typeLabel(type: ApprovalItem['type']): string {
    return type === 'plant' ? 'Usina' : 'Unidade Consumidora';
}

function typeBadgeVariant(type: ApprovalItem['type']): 'default' | 'secondary' {
    return type === 'plant' ? 'default' : 'secondary';
}

// ---------------------------------------------------------------------------
// Reject Reason Dialog
// ---------------------------------------------------------------------------

function RejectDialog({
    item,
    open,
    onOpenChange,
}: {
    item: ApprovalItem | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const rejectMutation = useRejectItem();
    const [reason, setReason] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const handleReject = async () => {
        if (!item) return;
        setSubmitting(true);
        try {
            await rejectMutation.mutateAsync({ item, reason: reason || undefined });
            onOpenChange(false);
            setReason('');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(val) => { onOpenChange(val); if (!val) setReason(''); }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Rejeitar {item ? typeLabel(item.type) : 'item'}</DialogTitle>
                    <DialogDescription>
                        {item
                            ? `Tem certeza que deseja rejeitar "${item.name}" de ${item.clientName}?`
                            : 'Tem certeza?'}
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-2">
                    <Label htmlFor="rejection-reason">Motivo da rejeição (opcional)</Label>
                    <Textarea
                        id="rejection-reason"
                        placeholder="Descreva o motivo da rejeição..."
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        rows={3}
                    />
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
                        Cancelar
                    </Button>
                    <Button variant="destructive" onClick={handleReject} disabled={submitting}>
                        {submitting ? (
                            <>
                                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                                Rejeitando...
                            </>
                        ) : (
                            <>
                                <XCircle className="mr-1 h-4 w-4" />
                                Rejeitar
                            </>
                        )}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

// ---------------------------------------------------------------------------
// Page Component
// ---------------------------------------------------------------------------

function ApprovalsPage() {
    const { data: items, isLoading, isError, error } = useApprovals();
    const approveMutation = useApproveItem();
    const [processingId, setProcessingId] = useState<string | null>(null);
    const [rejectTarget, setRejectTarget] = useState<ApprovalItem | null>(null);

    const handleApprove = async (item: ApprovalItem) => {
        setProcessingId(item.id);
        try {
            await approveMutation.mutateAsync(item);
        } finally {
            setProcessingId(null);
        }
    };

    const hasData = items && items.length > 0;

    return (
        <PageLayout
            header={
                <PageHeader
                    title="Aprovações Pendentes"
                    subtitle="Plantas e unidades consumidoras aguardando validação"
                />
            }
        >
            <Card className="overflow-hidden">
                <CardContent className="p-0">
                    {/* Loading */}
                    {isLoading && (
                        <div className="space-y-3 p-6">
                            {Array.from({ length: 4 }, (_, i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-muted" />)}
                        </div>
                    )}

                    {/* Error */}
                    {isError && !isLoading && (
                        <div className="flex min-h-56 flex-col items-center justify-center p-6 text-center">
                            <XCircle className="mb-3 h-9 w-9 text-destructive" />
                            <p className="font-medium text-destructive">Erro ao carregar aprovações</p>
                            <p className="mt-1 max-w-md text-sm text-muted-foreground">
                                {error instanceof Error
                                    ? error.message
                                    : 'Não foi possível carregar as aprovações pendentes.'}
                            </p>
                        </div>
                    )}

                    {/* Empty */}
                    {!isLoading && !isError && !hasData && (
                        <div className="m-5 flex min-h-56 flex-col items-center justify-center rounded-xl border border-dashed bg-muted/20 p-6 text-center">
                            <ClipboardCheck className="mb-3 h-9 w-9 text-muted-foreground" />
                            <p className="font-medium">Nenhuma pendencia</p>
                            <p className="mt-1 max-w-md text-sm text-muted-foreground">
                                Todas as plantas e unidades consumidoras foram revisadas.
                            </p>
                        </div>
                    )}

                    {/* Table */}
                    {!isLoading && !isError && hasData && (
                        <div className="overflow-x-auto">
                        <Table className="min-w-[760px]">
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Cliente</TableHead>
                                    <TableHead>Tipo</TableHead>
                                    <TableHead>Nome</TableHead>
                                    <TableHead>Data do Pedido</TableHead>
                                    <TableHead className="text-right">Ações</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {items!.map((item) => (
                                    <TableRow key={`${item.type}-${item.id}`}>
                                         <TableCell className="font-medium">
                                            {item.clientName}
                                        </TableCell>
                                        <TableCell>
                                            <Badge variant={typeBadgeVariant(item.type)}>
                                                {typeLabel(item.type)}
                                            </Badge>
                                        </TableCell>
                                        <TableCell>{item.name}</TableCell>
                                        <TableCell className="text-sm text-muted-foreground">
                                            {formatDate(item.createdAt)}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <div className="flex justify-end gap-2">
                                                <Button
                                                    variant="default"
                                                    size="sm"
                                                    onClick={() => handleApprove(item)}
                                                    disabled={processingId === item.id}
                                                >
                                                    {processingId === item.id ? (
                                                        <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                                                    ) : (
                                                        <CheckCircle2 className="mr-1 h-4 w-4" />
                                                    )}
                                                    Aprovar
                                                </Button>
                                                <Button
                                                    variant="destructive"
                                                    size="sm"
                                                    onClick={() => setRejectTarget(item)}
                                                    disabled={processingId === item.id}
                                                >
                                                    <XCircle className="mr-1 h-4 w-4" />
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

            {/* Reject reason dialog */}
            <RejectDialog
                item={rejectTarget}
                open={rejectTarget !== null}
                onOpenChange={(open) => {
                    if (!open) setRejectTarget(null);
                }}
            />
        </PageLayout>
    );
}

export default withAuth(ApprovalsPage, ['master']);
