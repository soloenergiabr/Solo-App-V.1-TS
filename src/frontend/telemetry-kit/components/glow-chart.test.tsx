// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

// recharts' ResponsiveContainer measures its parent via ResizeObserver, which
// reports 0x0 in jsdom, so the chart SVG (and its colored stops/strokes) never
// mounts. Replace it with a fixed-size wrapper so the real SVG renders and we
// can assert the design tokens actually reached the DOM.
vi.mock('recharts', async () => {
    const actual = await vi.importActual<typeof import('recharts')>('recharts')
    return {
        ...actual,
        ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
            <actual.ResponsiveContainer width={400} height={300}>
                {children as React.ReactElement}
            </actual.ResponsiveContainer>
        ),
    }
})

import { GlowChart } from './glow-chart'

describe('GlowChart', () => {
    it('shows an empty state when there is no data', () => {
        render(<GlowChart data={[]} dataKey="value" xKey="label" />)
        expect(screen.getByText('Sem dados no período')).toBeInTheDocument()
    })

    it('labels the period, unit and series for screen readers and sighted users', () => {
        render(
            <GlowChart
                data={[{ label: 'Jun', energy: 3 }]}
                dataKey="energy"
                xKey="label"
                valueLabel="Energia"
                unitLabel="kWh"
                periodLabel="Junho de 2026"
                showLegend
            />,
        )
        expect(screen.getByText('Energia (kWh)')).toBeInTheDocument()
        expect(screen.getByText('Junho de 2026')).toBeInTheDocument()
        expect(screen.getByRole('img', { name: /Energia, kWh, período: Junho de 2026/ })).toBeInTheDocument()
    })

    it('renders an explicit power curve mode for dense intraday readings', () => {
        render(
            <GlowChart
                data={[{ label: '08:00', power: 0.8 }, { label: '08:15', power: 1.2 }]}
                dataKey="power"
                xKey="label"
                mode="line"
                valueLabel="Potência"
                unitLabel="kW"
            />,
        )

        expect(screen.getByTestId('glow-chart')).toHaveAttribute('data-chart-mode', 'line')
        expect(screen.getByRole('img', { name: /Curva de Potência, kW.*2 pontos/ })).toBeInTheDocument()
    })

    it('uses design tokens, not hardcoded hex, for stroke', () => {
        const { container } = render(
            <GlowChart data={[{ label: 'a', v: 1 }, { label: 'b', v: 2 }]} dataKey="v" xKey="label" />,
        )
        const html = container.innerHTML
        // Positive assertion: the chart-1 design token reached the rendered DOM
        // (appears as stroke="var(--chart-1)" on the Area curve and as
        // stop-color="var(--chart-1)" on the gradient).
        expect(html).toContain('var(--chart-1)')
        // Verify no hardcoded hex colors from the old palette
        expect(html).not.toContain('#ff481e')
        expect(html).not.toContain('#f5a623')
        // Verify dark-only hardcoded tooltip colors are not present
        expect(html).not.toContain('hsl(0 0% 11%)')
        expect(html).not.toContain('hsl(0 0% 16%)')
        expect(html).not.toContain('hsl(48 9% 88%)')
    })
})
