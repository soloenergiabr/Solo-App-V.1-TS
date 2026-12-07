// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EnergyHomeScene } from './energy-home-scene';

const flowSpeed = (container: HTMLElement) =>
    parseFloat((container.querySelector('.hscene-cables') as HTMLElement).style.getPropertyValue('--hscene-flow'));

describe('EnergyHomeScene', () => {
    it('shows solar power, today energy and green energy flowing through the cables', () => {
        const { container } = render(
            <EnergyHomeScene powerKw={3.4} todayKwh={12.5} referenceKw={5} lastUpdated="2026-12-06T12:30:00.000Z" forceDaytime />
        );
        expect(screen.getByTestId('scene-power')).toHaveTextContent('3,4 kW');
        expect(screen.getAllByText('12,5 kWh').length).toBeGreaterThan(0);
        expect(screen.getByText('Gerando agora')).toBeInTheDocument();
        expect(screen.getByTestId('energy-home-scene')).toHaveAttribute('data-state', 'generating');
        expect(screen.getAllByTestId('scene-flow')).toHaveLength(3);
        expect(container.querySelector('.hscene-cable-flow.is-animated')).not.toBeNull();
        expect(screen.getByText('Solar')).toBeInTheDocument();
    });

    it('splits house and grid with the self-consumption of the last bill cycle', () => {
        render(<EnergyHomeScene powerKw={4} selfConsumptionShare={0.25} forceDaytime />);
        expect(screen.getByText('1 kW')).toBeInTheDocument();
        expect(screen.getByText('3 kW')).toBeInTheDocument();
        expect(screen.getByText('Casa (estimado)')).toBeInTheDocument();
        expect(screen.getByText(/25% usado direto na casa/)).toBeInTheDocument();
    });

    it('does not invent the house/grid split without a bill balance', () => {
        render(<EnergyHomeScene powerKw={4} forceDaytime />);
        expect(screen.getByText('Casa')).toBeInTheDocument();
        expect(screen.getByText(/aparece quando houver fatura/)).toBeInTheDocument();
    });

    it('stops at night and when the datalogger is offline', () => {
        const night = render(<EnergyHomeScene powerKw={0} forceDaytime={false} />);
        expect(screen.getByText(/Noite/)).toBeInTheDocument();
        expect(night.queryAllByTestId('scene-flow')).toHaveLength(0);
        night.unmount();

        render(<EnergyHomeScene powerKw={0.05} offlineSince="2026-10-12T08:54:40Z" forceDaytime />);
        expect(screen.getByTestId('energy-home-scene')).toHaveAttribute('data-state', 'offline');
        expect(screen.getByText(/Sem comunicação desde 12\/10/)).toBeInTheDocument();
        expect(screen.getByTestId('scene-power')).toHaveTextContent('—');
    });

    it('runs faster with more power', () => {
        const fast = render(<EnergyHomeScene powerKw={9} referenceKw={10} forceDaytime />);
        const fastSpeed = flowSpeed(fast.container);
        fast.unmount();
        const slow = render(<EnergyHomeScene powerKw={1} referenceKw={10} forceDaytime />);
        expect(fastSpeed).toBeLessThan(flowSpeed(slow.container));
    });
});
