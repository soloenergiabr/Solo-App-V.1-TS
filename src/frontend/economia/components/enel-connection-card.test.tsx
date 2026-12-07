// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

const get = vi.fn()
const post = vi.fn().mockResolvedValue({ data: { success: true } })
vi.mock('@/frontend/auth/hooks/useAuthenticatedApi', () => ({
    useAuthenticatedApi: () => ({ get, post, patch: vi.fn(), isAuthenticated: true }),
    apiErrorMessage: (_e: unknown, fallback: string) => fallback,
}))

const { EnelConnectionCard, connectionState } = await import('./enel-connection-card')

describe('EnelConnectionCard', () => {
    beforeEach(() => { get.mockReset(); post.mockClear() })

    it('lets the titular connect their own Enel account', async () => {
        get.mockResolvedValue({ data: { data: [] } })
        render(<EnelConnectionCard />)
        fireEvent.click(await screen.findByRole('button', { name: /conectar conta enel/i }))
        fireEvent.change(screen.getByLabelText(/e-mail da conta enel/i), { target: { value: 'cliente@x.com' } })
        fireEvent.change(screen.getByLabelText(/senha da enel/i), { target: { value: 'segredo' } })
        fireEvent.click(screen.getByRole('button', { name: /^conectar$/i }))
        await vi.waitFor(() => expect(post).toHaveBeenCalledWith('/client/enel-connections', { source: 'pessoa', email: 'cliente@x.com', password: 'segredo' }))
        expect(screen.getByText(/não vê nem guarda sua senha/i)).toBeInTheDocument()
    })

    it('stays hidden for payers (403)', async () => {
        get.mockRejectedValue({ response: { status: 403 } })
        const { container } = render(<EnelConnectionCard />)
        await vi.waitFor(() => expect(get).toHaveBeenCalled())
        expect(container).toBeEmptyDOMElement()
    })

    it('explains each connection state', () => {
        const base = { id: 'c', source: 'pessoa' as const, credentialsHint: 'c***@x.com', lastErrorMessage: null, monitoredUnits: 2 }
        expect(connectionState({ ...base, status: 'active', awaitingReview: true }).label).toBe('Em análise')
        expect(connectionState({ ...base, status: 'active', awaitingReview: false }).hint).toMatch(/2 UCs/)
        expect(connectionState({ ...base, status: 'needs_credentials', awaitingReview: false }).tone).toBe('bad')
    })
})
