// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { UnitsPanel, type UnitAccount } from './units-panel'

const unit = (over: Partial<UnitAccount> & { id: string }): UnitAccount => ({
    name: 'Conta', clientNumber: null, isGenerator: false, status: 'ok', ...over,
})

describe('UnitsPanel', () => {
    it('renders nothing without units', () => {
        const { container } = render(<UnitsPanel accounts={[]} />)
        expect(container).toBeEmptyDOMElement()
    })

    it('groups generators apart from consumers and shows the UC number', () => {
        render(
            <UnitsPanel
                accounts={[
                    unit({ id: 'a', name: 'Rua DOR PARENTE 00521', clientNumber: '56216699', isGenerator: true }),
                    unit({ id: 'b', name: 'Avenida ZEZE DIOGO 06280', clientNumber: '63239800' }),
                ]}
            />,
        )
        const geracao = screen.getByRole('region', { name: 'Geração' })
        const consumo = screen.getByRole('region', { name: 'Consumo' })
        expect(within(geracao).getByText('UC 56216699')).toBeInTheDocument()
        expect(within(consumo).getByText('UC 63239800')).toBeInTheDocument()
    })

    it('puts units needing attention first and counts them in the header', () => {
        render(
            <UnitsPanel
                accounts={[
                    unit({ id: 'ok', name: 'Rua A', clientNumber: '1', status: 'ok' }),
                    unit({ id: 'crit', name: 'Rua B', clientNumber: '2', status: 'critical' }),
                    unit({ id: 'warn', name: 'Rua C', clientNumber: '3', status: 'warning' }),
                ]}
            />,
        )
        const rows = screen.getAllByRole('listitem').map((li) => li.textContent ?? '')
        expect(rows[0]).toContain('UC 2')
        expect(rows[1]).toContain('UC 3')
        expect(rows[2]).toContain('UC 1')
        expect(screen.getByText(/2 com fatura em aberto/)).toBeInTheDocument()
    })

    it('shows a readable name instead of the raw all-caps address', () => {
        render(<UnitsPanel accounts={[unit({ id: 'a', name: 'Rua MARIO MAMEDE 00745 AP 1001 00745.', clientNumber: '00745' })]} />)
        expect(screen.getByText('Rua Mario Mamede 745 AP 1001')).toBeInTheDocument()
    })
})
