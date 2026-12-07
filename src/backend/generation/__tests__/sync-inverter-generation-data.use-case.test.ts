import { describe, it, expect, beforeEach, beforeAll, vi } from 'vitest'
import { InverterApiRepository } from '../repositories/inverter-api.repository';
import { InverterApiFactory } from '../repositories/inverter-api.factory';
import { SyncInverterGenerationDataUseCase } from '../use-cases/sync-inverter-generation-data.use-case';
import { InverterRepository } from '../repositories/inverter.repository';
import { InMemoryInverterRepository } from '../repositories/implementations/in-memory.inverter.repository';
import { GenerationUnitRepository } from '../repositories/generation-unit.repository';
import { InMemoryGenerationUnitRepository } from '../repositories/implementations/in-memory.generation-unit.repository';
import { UserContextModel } from '@/backend/auth/models/user-context.model';
import { InverterModel } from '../models/inverter.model';

const inverterRepository: InverterRepository = new InMemoryInverterRepository()
const generationUnitRepository: GenerationUnitRepository = new InMemoryGenerationUnitRepository()

describe('Sync Inverter Generation Data Use Case', () => {
    let mockUserContext: UserContextModel;

    beforeAll(async () => {
        await inverterRepository.create(new InverterModel(
            '1',
            'My inverter',
            'mock',
            '1',
            '1',
            '1',
            '1'
        ))
    })

    beforeEach(async () => {
        await generationUnitRepository.deleteAll()

        mockUserContext = new UserContextModel(
            'user123',
            'test@example.com',
            'Test User',
            ['user'],
            ['create_inverter', 'read_inverters'],
            'client123'
        );
    })

    it('should sync inverter generation data', async () => {
        const syncInverterGenerationDataUseCase = new SyncInverterGenerationDataUseCase(inverterRepository, generationUnitRepository)

        vi.useFakeTimers();
        vi.setSystemTime(new Date('2025-10-02T03:00:00.000Z'));

        await expect(syncInverterGenerationDataUseCase.execute({ inverterId: '1' })).resolves.not.toThrow()
        await expect(generationUnitRepository.findByInverterId('1')).resolves.toHaveLength(4)

        vi.setSystemTime(new Date('2025-10-02T04:00:00.000Z'));
        await expect(syncInverterGenerationDataUseCase.execute({ inverterId: '1' })).resolves.not.toThrow()
        await expect(generationUnitRepository.findByInverterId('1')).resolves.toHaveLength(5)

        vi.setSystemTime(new Date('2025-10-02T05:00:00.000Z'));
        await expect(syncInverterGenerationDataUseCase.execute({ inverterId: '1' })).resolves.not.toThrow()
        await expect(generationUnitRepository.findByInverterId('1')).resolves.toHaveLength(6)

        vi.setSystemTime(new Date('2025-11-02T06:00:00.000Z'));
        await expect(syncInverterGenerationDataUseCase.execute({ inverterId: '1' })).resolves.not.toThrow()
        await expect(generationUnitRepository.findByInverterId('1')).resolves.toHaveLength(9)
    })

    it('should sync inverter generation data if already has day generation', async () => {
        await generationUnitRepository.create({
            id: '1',
            power: 1,
            energy: 1,
            generationUnitType: 'day',
            inverterId: '1',
            timestamp: new Date()
        })

        const syncInverterGenerationDataUseCase = new SyncInverterGenerationDataUseCase(inverterRepository, generationUnitRepository)
        await expect(syncInverterGenerationDataUseCase.execute({ inverterId: '1' })).resolves.not.toThrow()
        await expect(generationUnitRepository.findByInverterId('1')).resolves.toHaveLength(4)
    })

    it('should not sync inverter generation data if inverter not found', async () => {
        const syncInverterGenerationDataUseCase = new SyncInverterGenerationDataUseCase(inverterRepository, generationUnitRepository)
        await expect(syncInverterGenerationDataUseCase.execute({ inverterId: '2' })).rejects.toThrow()
    })

    it('não sobrescreve agregados mês/ano com zero quando o provedor não retorna dados', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2025-10-15T15:00:00.000Z'));
        const spy = vi.spyOn(InverterApiFactory, 'create').mockReturnValue({
            getRealTimeGeneration: async () => ({ power: 0, energy: 0 }),
        } as unknown as InverterApiRepository)

        await generationUnitRepository.create({ id: 'm', power: 0, energy: 500, generationUnitType: 'month', inverterId: '1', timestamp: new Date() })
        await generationUnitRepository.create({ id: 'y', power: 0, energy: 4000, generationUnitType: 'year', inverterId: '1', timestamp: new Date() })

        await new SyncInverterGenerationDataUseCase(inverterRepository, generationUnitRepository).execute({ inverterId: '1' })

        const units = await generationUnitRepository.findByInverterId('1')
        expect(units.find(u => u.generationUnitType === 'month')?.energy).toBe(500)
        expect(units.find(u => u.generationUnitType === 'year')?.energy).toBe(4000)
        spy.mockRestore()
        vi.useRealTimers()
    })

    it('mês = soma dos dias do mês e ano = soma dos meses (não o kWh de hoje)', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2025-10-15T15:00:00.000Z'));
        const spy = vi.spyOn(InverterApiFactory, 'create').mockReturnValue({
            getRealTimeGeneration: async () => ({ power: 3, energy: 20 }),
        } as unknown as InverterApiRepository)

        await generationUnitRepository.create({ id: 'd1', power: 0, energy: 30, generationUnitType: 'day', inverterId: '1', timestamp: new Date('2025-10-13T15:00:00.000Z') })
        await generationUnitRepository.create({ id: 'd2', power: 0, energy: 25, generationUnitType: 'day', inverterId: '1', timestamp: new Date('2025-10-14T15:00:00.000Z') })
        await generationUnitRepository.create({ id: 'm9', power: 0, energy: 900, generationUnitType: 'month', inverterId: '1', timestamp: new Date('2025-09-15T12:00:00.000Z') })

        await new SyncInverterGenerationDataUseCase(inverterRepository, generationUnitRepository).execute({ inverterId: '1' })

        const units = await generationUnitRepository.findByInverterId('1')
        const october = units.find(u => u.generationUnitType === 'month' && u.timestamp.getUTCMonth() === 9)
        expect(october?.energy).toBe(75)
        expect(units.find(u => u.generationUnitType === 'year')?.energy).toBe(975)
        spy.mockRestore()
        vi.useRealTimers()
    })

    it('grava a curva do dia do provedor como pontos real_time, sem duplicar e sem inventar energia em lacunas', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2025-10-15T15:00:00.000Z'));
        const t = (hhmm: string) => new Date(`2025-10-15T${hhmm}:00.000Z`)
        const spy = vi.spyOn(InverterApiFactory, 'create').mockReturnValue({
            getRealTimeGeneration: async () => ({ power: 4, energy: 9 }),
            getIntradayCurve: async () => [
                { timestamp: t('12:00'), powerKw: 2 },
                { timestamp: t('12:30'), powerKw: 4 },   // 30 min: (2+4)/2*0.5 = 1.5 kWh
                { timestamp: t('14:00'), powerKw: 4 },   // lacuna de 1h30: não soma
                { timestamp: t('16:00'), powerKw: 9 },   // futuro: ignorado
            ],
        } as unknown as InverterApiRepository)
        const useCase = new SyncInverterGenerationDataUseCase(inverterRepository, generationUnitRepository)

        await useCase.execute({ inverterId: '1' })
        vi.setSystemTime(new Date('2025-10-15T15:30:00.000Z'));
        await useCase.execute({ inverterId: '1' })

        const curve = (await generationUnitRepository.findByInverterId('1')).filter(u => u.source === 'api_curve')
            .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())
        expect(curve.map(u => [u.timestamp.toISOString().slice(11, 16), u.power, u.energy])).toEqual([
            ['12:00', 2, 0], ['12:30', 4, 1.5], ['14:00', 4, 1.5],
        ])
        spy.mockRestore()
        vi.useRealTimers()
    })
})
