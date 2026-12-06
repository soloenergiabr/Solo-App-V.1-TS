import { describe, expect, it } from 'vitest';
import { UserContextModel } from '@/backend/auth/models/user-context.model';
import { InverterModel } from '../models/inverter.model';
import { GenerationUnitModel } from '../models/generation-unit.model';
import { InMemoryGenerationUnitRepository } from '../repositories/implementations/in-memory.generation-unit.repository';
import { InMemoryInverterRepository } from '../repositories/implementations/in-memory.inverter.repository';
import { GetDashboardAnalyticsUseCase } from '../use-cases/get-dashboard-analytics.use-case';

describe('GetDashboardAnalyticsUseCase realtime series', () => {
    it('keeps the latest reading per inverter in each 5-minute bucket', async () => {
        const inverters = new InMemoryInverterRepository();
        const units = new InMemoryGenerationUnitRepository();
        await inverters.create(new InverterModel('inv-1', 'Inversor 1', 'hoymiles', 'provider-1', undefined, undefined, undefined, 'client-1'));
        await inverters.create(new InverterModel('inv-2', 'Inversor 2', 'hoymiles', 'provider-2', undefined, undefined, undefined, 'client-1'));

        const readings = [
            { inverterId: 'inv-1', timestamp: '2026-03-10T12:01:00.000Z', power: 1, energy: 10 },
            { inverterId: 'inv-1', timestamp: '2026-03-10T12:04:00.000Z', power: 1.5, energy: 11 },
            { inverterId: 'inv-2', timestamp: '2026-03-10T12:03:00.000Z', power: 0.5, energy: 4 },
            { inverterId: 'inv-1', timestamp: '2026-03-10T12:08:00.000Z', power: 2, energy: 13 },
            { inverterId: 'inv-2', timestamp: '2026-03-10T12:09:00.000Z', power: 1, energy: 5 },
        ];
        for (const reading of readings) {
            await units.create(new GenerationUnitModel({
                ...reading,
                timestamp: new Date(reading.timestamp),
                generationUnitType: 'real_time',
            }));
        }

        const context = new UserContextModel(
            'user-1',
            'client@example.com',
            'Client',
            ['client'],
            ['read_generation_data'],
            'client-1',
        );
        const useCase = new GetDashboardAnalyticsUseCase(inverters, units);
        const result = await useCase.execute(context, {
            generationUnitType: 'real_time',
            startDate: '2026-03-10T00:00:00.000Z',
            endDate: '2026-03-10T23:59:59.999Z',
        });

        expect(result.timeSeries).toHaveLength(2);
        expect(result.timeSeries[0]).toMatchObject({ power: 2, energy: 15, inverterCount: 2 });
        expect(result.timeSeries[1]).toMatchObject({ power: 3, energy: 18, inverterCount: 2 });
        expect(result.overview.totalPower).toBe(3);
    });
});
