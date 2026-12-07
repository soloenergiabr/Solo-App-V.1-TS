// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('recharts', async () => {
    const actual = await vi.importActual<typeof import('recharts')>('recharts');
    return {
        ...actual,
        ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
            <actual.ResponsiveContainer width={600} height={300}>
                {children as React.ReactElement}
            </actual.ResponsiveContainer>
        ),
    };
});

import { GenerationChart } from './generation-chart';

const at = (hh: number, mm = 0) => new Date(2026, 11, 5, hh, mm).toISOString();

describe('GenerationChart', () => {
    it('shows a friendly empty state', () => {
        render(<GenerationChart points={[]} periodType="real_time" />);
        expect(screen.getByTestId('generation-chart-empty')).toHaveTextContent('Sem leituras neste período');
    });

    it('draws the day power curve with peak, day energy and reading count', () => {
        render(
            <GenerationChart
                periodType="real_time"
                day={new Date(2026, 11, 5)}
                points={[
                    { timestamp: at(8), power: 1.2, energy: 0.5 },
                    { timestamp: at(12), power: 5.1, energy: 12 },
                    { timestamp: at(16), power: 2, energy: 25.3 },
                ]}
            />
        );
        const chart = screen.getByTestId('generation-chart');
        expect(chart).toHaveAttribute('data-chart-mode', 'curve');
        expect(chart.getAttribute('aria-label')).toMatch(/pico de 5,1 kW às 12:00/);
        expect(screen.getByText('25,3 kWh')).toBeInTheDocument();
        expect(screen.getByText('3 leituras')).toBeInTheDocument();
    });

    it('draws energy bars with total, average and the best period', () => {
        render(
            <GenerationChart
                periodType="day"
                points={[
                    { timestamp: at(12), power: 0, energy: 20 },
                    { timestamp: new Date(2026, 11, 6, 12).toISOString(), power: 0, energy: 40 },
                ]}
            />
        );
        const chart = screen.getByTestId('generation-chart');
        expect(chart).toHaveAttribute('data-chart-mode', 'bars');
        expect(screen.getByText('60 kWh')).toBeInTheDocument();
        expect(screen.getByText('30 kWh')).toBeInTheDocument();
        expect(chart.getAttribute('aria-label')).toMatch(/melhor dia: 06\/12 com 40 kWh/);
    });
});
