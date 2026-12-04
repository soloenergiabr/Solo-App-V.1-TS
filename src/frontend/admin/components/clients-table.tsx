'use client';

import { useEffect, useState } from 'react';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { useAuthenticatedApi } from '@/frontend/auth/hooks/useAuthenticatedApi';
import { EditClientDialog } from './edit-client-dialog';
import { DeleteClientDialog } from './delete-client-dialog';
import { Eye, Search, UsersRound } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { ExportMenu, downloadCsv } from '@/frontend/lib/export';

const STATUS_LABEL: Record<string, string> = { client: 'Cliente', lead: 'Lead', inactive: 'Inativo' };

interface Client {
    id: string;
    name: string;
    email: string;
    status: string;
    createdAt: string;
    phone?: string;
    cpfCnpj: string;
}

export function ClientsTable() {
    const api = useAuthenticatedApi();
    const router = useRouter();
    const [clients, setClients] = useState<Client[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [search, setSearch] = useState('');

    const fetchClients = async () => {
        if (!api.isAuthenticated) return;

        try {
            setIsLoading(true);
            const response = await api.get('/admin/clients');
            if (response.data.success) {
                setClients(response.data.data);
            } else {
                toast.error(response.data.message || 'Erro ao buscar clientes');
            }
        } catch (error: unknown) {
            console.error('Error fetching clients:', error);
            toast.error('Erro ao carregar lista de clientes');
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchClients();
    }, []);

    const getStatusBadge = (status: string) => {
        switch (status) {
            case 'client':
                return <Badge variant="success">Cliente</Badge>;
            case 'lead':
                return <Badge variant="warning">Lead</Badge>;
            case 'inactive':
                return <Badge variant="destructive">Inativo</Badge>;
            default:
                return <Badge variant="outline">{status}</Badge>;
        }
    };

    if (isLoading) {
        return (
            <div className="space-y-3 rounded-xl border p-4">
                {Array.from({ length: 5 }, (_, i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-muted" />)}
            </div>
        );
    }

    const term = search.trim().toLowerCase();
    const digits = term.replace(/\D/g, '');
    const visible = term
        ? clients.filter((c) =>
            c.name.toLowerCase().includes(term)
            || c.email.toLowerCase().includes(term)
            || (digits.length > 0 && c.cpfCnpj.replace(/\D/g, '').includes(digits)))
        : clients;

    return (
        <div className="space-y-4">
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome, e-mail ou CPF/CNPJ"
                className="pl-9"
                aria-label="Buscar clientes"
            />
        </div>
        <ExportMenu
            disabled={visible.length === 0}
            onCsv={() => downloadCsv(
                'clientes',
                ['Nome', 'E-mail', 'CPF/CNPJ', 'Telefone', 'Status', 'Data de cadastro'],
                visible.map((c) => [
                    c.name,
                    c.email,
                    c.cpfCnpj,
                    c.phone ?? '',
                    STATUS_LABEL[c.status] ?? c.status,
                    new Date(c.createdAt).toLocaleDateString('pt-BR'),
                ]),
            )}
        />
        </div>
        <div className="overflow-x-auto rounded-xl border bg-card">
            <Table className="min-w-[760px]">
                <TableHeader>
                    <TableRow>
                        <TableHead>Nome</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Data de Cadastro</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {visible.length === 0 ? (
                        <TableRow>
                            <TableCell colSpan={5} className="h-48 text-center">
                                <div className="flex flex-col items-center gap-2 text-muted-foreground">
                                    <UsersRound className="h-7 w-7" />
                                    <span className="font-medium text-foreground">{term ? 'Nenhum cliente encontrado para essa busca.' : 'Nenhum cliente cadastrado ainda.'}</span>
                                    {!term && <span className="text-sm">Use “Novo cliente” para incluir o primeiro cadastro.</span>}
                                </div>
                            </TableCell>
                        </TableRow>
                    ) : (
                        visible.map((client) => (
                            <TableRow
                                key={client.id}
                                className="cursor-pointer transition-colors hover:bg-muted/40"
                                onClick={() => router.push(`/clients/${client.id}`)}
                            >
                                <TableCell className="font-medium">{client.name}</TableCell>
                                <TableCell>{client.email}</TableCell>
                                <TableCell>
                                    {getStatusBadge(client.status)}
                                </TableCell>
                                <TableCell>
                                    {new Date(client.createdAt).toLocaleDateString('pt-BR')}
                                </TableCell>
                                {/* Acoes nao abrem o cliente ao clicar. */}
                                <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                                    <div className="flex justify-end gap-2">
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            onClick={() => router.push(`/clients/${client.id}`)}
                                            title="Ver Detalhes"
                                        >
                                            <Eye className="h-4 w-4" />
                                        </Button>
                                        <EditClientDialog
                                            client={client}
                                            onSuccess={fetchClients}
                                        />
                                        <DeleteClientDialog
                                            clientId={client.id}
                                            clientName={client.name}
                                            clientStatus={client.status}
                                            clientCpf={client.cpfCnpj}
                                            onSuccess={fetchClients}
                                        />
                                    </div>
                                </TableCell>
                            </TableRow>
                        ))
                    )}
                </TableBody>
            </Table>
        </div>
        </div>
    );
}
