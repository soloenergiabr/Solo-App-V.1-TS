// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EnergyHomeScene } from './energy-home-scene';

describe('EnergyHomeScene', () => {
    it('shows live inverter power, today energy and animates the flow while generating', () => {
        const { container } = render(
            <EnergyHomeScene powerKw={3.4} todayKwh={12.5} referenceKw={5} lastUpdated="2026-12-06T12:30:00.000Z" forceDaytime />
        );
        expect(screen.getByTestId('scene-power')).toHaveTextContent('3,4 kW');
        expect(screen.getByText('12,5 kWh')).toBeInTheDocument();
        expect(screen.getByText('Gerando agora')).toBeInTheDocument();
        expect(screen.getByTestId('energy-home-scene')).toHaveAttribute('data-state', 'generating');
        expect(container.querySelectorAll('animateMotion').length).toBeGreaterThan(0);
        expect(screen.getByText(/divisão entre casa e rede é ilustrativa/i)).toBeInTheDocument();
    });

    it('stops the particles and shows the night state without generation', () => {
        const { container } = render(<EnergyHomeScene powerKw={0} forceDaytime={false} />);
        expect(screen.getByText(/Noite/)).toBeInTheDocument();
        expect(screen.getByTestId('energy-home-scene')).toHaveAttribute('data-state', 'night');
        expect(container.querySelectorAll('animateMotion')).toHaveLength(0);
    });

    it('runs faster with more power', () => {
        const durOf = (powerKw: number) => {
            const { container, unmount } = render(<EnergyHomeScene powerKw={powerKw} referenceKw={10} forceDaytime />);
            const dur = parseFloat(container.querySelector('animateMotion')!.getAttribute('dur')!);
            unmount();
            return dur;
        };
        expect(durOf(9)).toBeLessThan(durOf(1));
    });
});
