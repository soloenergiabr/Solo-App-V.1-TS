// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { PlantsListScreen } from './plants-list-screen'

const mockGet = vi.fn()

vi.mock('@/frontend/auth/hooks/useAuthenticatedApi', () => ({
    useAuthenticatedApi: () => ({
        axiosInstance: { get: mockGet },
        isAuthenticated: true,
    }),
}))

vi.mock('next/navigation', () => ({
    usePathname: () => '/plants',
}))

vi.mock('next/link', () => ({
    default: ({ href, children }: { href: string; children: React.ReactNode }) => (
        <a href={href}>{children}</a>
    ),
}))

vi.mock('@/components/ui/page-layout', () => ({
    PageLayout: ({ children, header }: { children: React.ReactNode; header: React.ReactNode }) => (
        <main>{header}{children}</main>
    ),
    PageHeader: ({ title, actions }: { title: string; actions?: React.ReactNode }) => (
        <header><h1>{title}</h1>{actions}</header>
    ),
    PageEmpty: ({ title, action }: { title: string; action?: React.ReactNode }) => (
        <section><h2>{title}</h2>{action}</section>
    ),
}))

describe('PlantsListScreen', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('shows existing plants and links separately to add a plant and configure rateio', async () => {
        mockGet.mockResolvedValue({
            data: {
                success: true,
                data: [{
                    id: 'plant-1',
                    name: 'Usina da Casa',
                    installedPowerKw: '6.5',
                    city: 'Campinas',
                    state: 'SP',
                    validationStatus: 'confirmed',
                    rejectionReason: null,
                    _count: { inverters: 2, consumerUnits: 1 },
                }],
            },
        })

        render(<PlantsListScreen />)

        expect(await screen.findByText('Usina da Casa')).toBeInTheDocument()
        expect(screen.getByText('Aprovada')).toBeInTheDocument()
        expect(screen.getByText('6,5 kW instalados')).toBeInTheDocument()
        expect(screen.getByRole('link', { name: /Adicionar usina/ })).toHaveAttribute('href', '/plants/wizard')
        expect(screen.getAllByRole('link', { name: /Configurar rateio|Acessar rateio/ })[0]).toHaveAttribute(
            'href',
            '/consumo?tab=rateio',
        )
        await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/client/plants'))
    })
})
