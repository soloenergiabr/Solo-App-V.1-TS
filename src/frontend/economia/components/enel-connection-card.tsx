'use client'

import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Clock, KeyRound, Loader2, PlugZap, ShieldCheck, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { apiErrorMessage, useAuthenticatedApi } from '@/frontend/auth/hooks/useAuthenticatedApi'
import { cn } from '@/lib/utils'

export interface ClientEnelConnection {
    id: string
    source: 'pessoa' | 'empresa'
    status: 'syncing' | 'active' | 'needs_credentials' | 'error' | string
    credentialsHint: string | null
    lastErrorMessage: string | null
    awaitingReview: boolean
    monitoredUnits: number
}

type DialogMode = { kind: 'create' } | { kind: 'password'; connection: ClientEnelConnection } | null

export function connectionState(connection: ClientEnelConnection): { label: string; tone: 'ok' | 'wait' | 'bad'; hint: string } {
    if (connection.status === 'needs_credentials' || connection.status === 'error') {
        return {
            label: 'Senha recusada pela Enel',
            tone: 'bad',
            hint: connection.lastErrorMessage ?? 'Atualize a senha para voltarmos a buscar suas faturas.',
        }
    }
    if (connection.status === 'syncing') {
        return { label: 'Conectando…', tone: 'wait', hint: 'Estamos listando as unidades da sua conta na Enel.' }
    }
    if (connection.awaitingReview) {
        return { label: 'Em análise', tone: 'wait', hint: 'Nossa equipe está conferindo suas UCs. As faturas aparecem aqui assim que liberarmos.' }
    }
    return {
        label: 'Conectada',
        tone: 'ok',
        hint: `${connection.monitoredUnits} ${connection.monitoredUnits === 1 ? 'UC com busca automática' : 'UCs com busca automática'} das faturas.`,
    }
}

const TONE = {
    ok: 'text-success',
    wait: 'text-warning',
    bad: 'text-destructive',
} as const

/**
 * Conexão da conta Enel feita pelo próprio cliente: ele informa o login do site da Enel,
 * a senha segue direto para o serviço de busca de faturas e a nossa equipe aprova as UCs.
 */
export function EnelConnectionCard({ className }: { className?: string }) {
    const api = useAuthenticatedApi()
    const [connections, setConnections] = useState<ClientEnelConnection[] | null>(null)
    const [forbidden, setForbidden] = useState(false)
    const [dialog, setDialog] = useState<DialogMode>(null)

    const load = useCallback(async () => {
        if (!api.isAuthenticated) return
        try {
            const res = await api.get('/client/enel-connections')
            setConnections(res.data?.data ?? [])
        } catch (error: any) {
            // Pagador de UC não conecta a conta do titular: o card simplesmente não aparece.
            if (error?.response?.status === 403) setForbidden(true)
            else setConnections([])
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [api.isAuthenticated])

    useEffect(() => { void load() }, [load])

    // Enquanto a Enel lista as UCs, atualiza sozinho.
    useEffect(() => {
        if (!connections?.some((c) => c.status === 'syncing')) return
        const timer = setInterval(() => void load(), 15_000)
        return () => clearInterval(timer)
    }, [connections, load])

    if (forbidden || connections === null) return null

    return (
        <section
            data-testid="enel-connection-card"
            className={cn('rounded-2xl border bg-card p-4 sm:p-5', className)}
        >
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                    <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                        <PlugZap className="size-5" />
                    </div>
                    <div>
                        <h2 className="font-display font-semibold text-foreground">Conta da Enel</h2>
                        <p className="text-sm text-muted-foreground">
                            {connections.length === 0
                                ? 'Conecte sua conta para suas faturas chegarem aqui sozinhas, todo mês.'
                                : 'Suas faturas são buscadas automaticamente na Enel.'}
                        </p>
                    </div>
                </div>
                {connections.length === 0 && (
                    <Button onClick={() => setDialog({ kind: 'create' })}>
                        <PlugZap className="size-4" /> Conectar conta Enel
                    </Button>
                )}
            </div>

            {connections.length > 0 && (
                <ul className="mt-4 divide-y rounded-xl border">
                    {connections.map((connection) => {
                        const state = connectionState(connection)
                        const Icon = state.tone === 'ok' ? CheckCircle2 : state.tone === 'bad' ? TriangleAlert : Clock
                        return (
                            <li key={connection.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                                <div className="min-w-0">
                                    <div className="truncate text-sm font-medium text-foreground">
                                        {connection.credentialsHint ?? 'Conta Enel'}
                                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                                            {connection.source === 'empresa' ? 'Empresa' : 'Pessoa física'}
                                        </span>
                                    </div>
                                    <div className={cn('mt-0.5 flex items-center gap-1.5 text-xs font-medium', TONE[state.tone])}>
                                        <Icon className="size-3.5" /> {state.label}
                                    </div>
                                    <p className="mt-0.5 text-xs text-muted-foreground">{state.hint}</p>
                                </div>
                                {state.tone === 'bad' && (
                                    <Button size="sm" variant="outline" onClick={() => setDialog({ kind: 'password', connection })}>
                                        <KeyRound className="size-3.5" /> Atualizar senha
                                    </Button>
                                )}
                            </li>
                        )
                    })}
                </ul>
            )}

            <EnelCredentialsDialog
                mode={dialog}
                onClose={() => setDialog(null)}
                onDone={() => { setDialog(null); void load() }}
            />
        </section>
    )
}

function EnelCredentialsDialog({ mode, onClose, onDone }: { mode: DialogMode; onClose: () => void; onDone: () => void }) {
    const api = useAuthenticatedApi()
    const [source, setSource] = useState<'pessoa' | 'empresa'>('pessoa')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        setPassword('')
        setError(null)
        if (mode?.kind === 'create') { setEmail(''); setSource('pessoa') }
    }, [mode])

    const submit = async (event: React.FormEvent) => {
        event.preventDefault()
        if (!mode) return
        setSaving(true)
        setError(null)
        try {
            if (mode.kind === 'create') {
                await api.post('/client/enel-connections', { source, email, password })
            } else {
                await api.patch(`/client/enel-connections/${mode.connection.id}`, { email, password })
            }
            setPassword('')
            onDone()
        } catch (err) {
            setError(apiErrorMessage(err, 'Não foi possível conectar agora'))
        } finally {
            setSaving(false)
        }
    }

    return (
        <Dialog open={mode !== null} onOpenChange={(open) => { if (!open) onClose() }}>
            <DialogContent className="sm:max-w-md">
                <form onSubmit={submit} className="space-y-4">
                    <DialogHeader>
                        <DialogTitle>{mode?.kind === 'password' ? 'Atualizar senha da Enel' : 'Conectar conta da Enel'}</DialogTitle>
                        <DialogDescription>
                            Use o mesmo e-mail e senha do site ou app da Enel Ceará.
                        </DialogDescription>
                    </DialogHeader>

                    {mode?.kind === 'create' && (
                        <div className="grid grid-cols-2 gap-1 rounded-xl border bg-muted/50 p-1 text-sm" role="radiogroup" aria-label="Tipo de conta">
                            {(['pessoa', 'empresa'] as const).map((option) => (
                                <button
                                    key={option}
                                    type="button"
                                    role="radio"
                                    aria-checked={source === option}
                                    onClick={() => setSource(option)}
                                    className={cn(
                                        'rounded-lg px-3 py-1.5 transition-colors',
                                        source === option ? 'bg-card font-semibold text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    {option === 'pessoa' ? 'Pessoa física' : 'Empresa'}
                                </button>
                            ))}
                        </div>
                    )}

                    <div className="space-y-1.5">
                        <Label htmlFor="enel-email">E-mail da conta Enel</Label>
                        <Input id="enel-email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="enel-password">Senha da Enel</Label>
                        <Input id="enel-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
                    </div>

                    <p className="flex gap-2 rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground">
                        <ShieldCheck className="size-4 shrink-0 text-success" />
                        A senha vai criptografada direto para o serviço que busca suas faturas na Enel. A equipe Solo não vê nem guarda sua senha.
                    </p>

                    {error && <p className="text-sm text-destructive">{error}</p>}

                    <DialogFooter>
                        <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
                        <Button type="submit" disabled={saving || !email || !password}>
                            {saving && <Loader2 className="size-4 animate-spin" />}
                            {mode?.kind === 'password' ? 'Salvar senha' : 'Conectar'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
