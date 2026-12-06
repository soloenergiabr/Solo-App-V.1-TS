// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EnergyFlowDiagram } from './energy-flow-diagram';

describe('EnergyFlowDiagram', () => {
    it('shows measured inverter power and clearly marks unmeasured home/grid data', () => {
        render(<EnergyFlowDiagram powerKw={3.4} lastUpdated="2026-12-06T12:30:00.000Z" />);

        expect(screen.getByText('3,4 kW')).toBeInTheDocument();
        expect(screen.getByText('Consumo não medido')).toBeInTheDocument();
        expect(screen.getByText('Injeção não medida')).toBeInTheDocument();
        expect(screen.getByText(/caminho até casa e rede é ilustrativo/i)).toBeInTheDocument();
    });
});
