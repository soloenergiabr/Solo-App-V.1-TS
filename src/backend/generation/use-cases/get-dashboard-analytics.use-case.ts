import { z } from "zod";
import { InverterRepository } from "../repositories/inverter.repository";
import { GenerationUnitRepository } from "../repositories/generation-unit.repository";
import { UserContext } from '@/backend/auth/models/user-context.model';
import { GenerationUnitType } from "../models/generation-unit.model";

// Request Schema
export const GetDashboardAnalyticsRequestSchema = z.object({
    generationUnitType: z.enum(['real_time', 'day', 'month', 'year']).optional(),
    inverterIds: z.array(z.string()).optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    clientId: z.string().optional(),
});

// Response Schema
export const GetDashboardAnalyticsResponseSchema = z.object({
    overview: z.object({
        totalEnergy: z.number(),
        totalPower: z.number(),
        averageEnergy: z.number(),
        averagePower: z.number(),
        peakPower: z.number(),
        peakPowerTimestamp: z.string().optional(),
        totalInverters: z.number(),
        activeInverters: z.number(),
        totalDataPoints: z.number(),
    }),
    timeSeries: z.array(z.object({
        timestamp: z.string(),
        energy: z.number(),
        power: z.number(),
        inverterCount: z.number(),
    })),
    byInverter: z.array(z.object({
        inverterId: z.string(),
        inverterName: z.string(),
        provider: z.string(),
        totalEnergy: z.number(),
        totalPower: z.number(),
        averageEnergy: z.number(),
        averagePower: z.number(),
        peakPower: z.number(),
        dataPoints: z.number(),
        lastUpdate: z.string().optional(),
    })),
    byType: z.object({
        real_time: z.object({
            totalEnergy: z.number(),
            totalPower: z.number(),
            dataPoints: z.number(),
        }).optional(),
        day: z.object({
            totalEnergy: z.number(),
            totalPower: z.number(),
            dataPoints: z.number(),
        }).optional(),
        month: z.object({
            totalEnergy: z.number(),
            totalPower: z.number(),
            dataPoints: z.number(),
        }).optional(),
        year: z.object({
            totalEnergy: z.number(),
            totalPower: z.number(),
            dataPoints: z.number(),
        }).optional(),
    }),
    comparison: z.object({
        previousPeriod: z.object({
            totalEnergy: z.number(),
            totalPower: z.number(),
            dataPoints: z.number(),
        }).optional(),
        percentageChange: z.object({
            energy: z.number(),
            power: z.number(),
        }).optional(),
    }).optional(),
    filters: z.object({
        generationUnitType: z.string().optional(),
        inverterIds: z.array(z.string()).optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        appliedFilters: z.number(),
    }),
});

// Types
export type GetDashboardAnalyticsRequest = z.infer<typeof GetDashboardAnalyticsRequestSchema>;
export type GetDashboardAnalyticsResponse = z.infer<typeof GetDashboardAnalyticsResponseSchema>;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Inicio do periodo anterior. Mes e ano voltam pelo calendario (subtrair a duracao
 * fazia o "mes anterior" comecar no dia 2, ou 1 dia antes, conforme o tamanho do mes).
 */
export function previousPeriodStart(start: Date, end: Date): Date {
    const days = (end.getTime() - start.getTime()) / DAY_MS;
    const shifted = new Date(start);
    if (days >= 27 && days <= 32) {
        shifted.setUTCMonth(shifted.getUTCMonth() - 1);
        return shifted;
    }
    if (days >= 364 && days <= 367) {
        shifted.setUTCFullYear(shifted.getUTCFullYear() - 1);
        return shifted;
    }
    return new Date(start.getTime() - (end.getTime() - start.getTime()));
}

export class GetDashboardAnalyticsUseCase {
    constructor(
        private inverterRepository: InverterRepository,
        private generationUnitRepository: GenerationUnitRepository
    ) { }

    async execute(
        userContext: UserContext,
        request?: GetDashboardAnalyticsRequest
    ): Promise<GetDashboardAnalyticsResponse> {
        // Verificar permissões
        if (!userContext.hasPermission('read_generation_data')) {
            throw new Error('User does not have permission to read generation data');
        }

        let clientId = undefined;

        if (userContext.hasRole("master") && request?.clientId) {
            clientId = request.clientId;
        } else {
            clientId = userContext.clientId;
        }

        const allInverters = await this.inverterRepository.find();
        const clientInverters = allInverters.filter(
            inv => !clientId || inv.clientId === clientId
        );

        if (clientInverters.length === 0) {
            return this.createEmptyResponse(request);
        }

        const targetInverterIds = request?.inverterIds && request.inverterIds.length > 0
            ? request.inverterIds.filter(id => clientInverters.some(inv => inv.id === id))
            : clientInverters.map(inv => inv.id);

        if (targetInverterIds.length === 0) {
            return this.createEmptyResponse(request);
        }
        const allUnits = await this.generationUnitRepository.findByInverterIds(
            targetInverterIds,
            {
                generationUnitType: request?.generationUnitType,
                startDate: request?.startDate ? new Date(request.startDate) : undefined,
                endDate: request?.endDate ? new Date(request.endDate) : undefined,
            }
        );

        let totalEnergy = 0;
        if (request?.generationUnitType === 'real_time') {
            const maxEnergyByInverter = new Map<string, number>();
            allUnits.forEach(unit => {
                const current = maxEnergyByInverter.get(unit.inverterId) || 0;
                if (unit.energy > current) {
                    maxEnergyByInverter.set(unit.inverterId, unit.energy);
                }
            });
            totalEnergy = Array.from(maxEnergyByInverter.values()).reduce((sum, e) => sum + e, 0);
        } else {
            totalEnergy = allUnits.reduce((sum, unit) => sum + unit.energy, 0);
        }
        const averageEnergy = allUnits.length > 0 ? totalEnergy / allUnits.length : 0;
        const latestByInverter = new Map<string, (typeof allUnits)[number]>();
        allUnits.forEach(unit => {
            const latest = latestByInverter.get(unit.inverterId);
            if (!latest || unit.timestamp > latest.timestamp) latestByInverter.set(unit.inverterId, unit);
        });
        const currentPower = Array.from(latestByInverter.values()).reduce((sum, unit) => sum + unit.power, 0);
        const totalPower = currentPower;
        // Média das leituras reais (antes era a potência atual dividida pelo nº de pontos).
        const averagePower = allUnits.length > 0
            ? allUnits.reduce((sum, unit) => sum + unit.power, 0) / allUnits.length
            : 0;

        const peakPowerUnit = allUnits.reduce((max, unit) =>
            unit.power > max.power ? unit : max,
            allUnits[0] || { power: 0, timestamp: new Date() }
        );

        const activeInverterIds = new Set(allUnits.map(unit => unit.inverterId));

        let timeSeries: Array<{ timestamp: string; energy: number; power: number; inverterCount: number }>;

        if (request?.generationUnitType === 'real_time') {
            // Para real_time: uma amostra por inversor a cada 5 minutos. Se houver
            // leituras repetidas no mesmo intervalo, usa a mais recente em vez de
            // somar valores de potência e energia acumulada.
            const timeSeriesMap = new Map<string, {
                inverters: Map<string, { energy: number; power: number; timestamp: Date }>;
                timestamp: Date;
            }>();

            allUnits.forEach(unit => {
                const date = new Date(unit.timestamp);
                const roundedTimestamp = Math.floor(date.getTime() / (5 * 60 * 1000)) * (5 * 60 * 1000);
                const roundedDate = new Date(roundedTimestamp);
                const timeKey = roundedDate.toISOString();

                const existing = timeSeriesMap.get(timeKey) || {
                    inverters: new Map(),
                    timestamp: roundedDate
                };
                const current = existing.inverters.get(unit.inverterId);
                if (!current || unit.timestamp > current.timestamp) {
                    existing.inverters.set(unit.inverterId, {
                        energy: unit.energy,
                        power: unit.power,
                        timestamp: unit.timestamp,
                    });
                }
                timeSeriesMap.set(timeKey, existing);
            });

            timeSeries = Array.from(timeSeriesMap.entries())
                .map(([, data]) => ({
                    timestamp: data.timestamp.toISOString(),
                    energy: Array.from(data.inverters.values()).reduce((sum, reading) => sum + reading.energy, 0),
                    power: Array.from(data.inverters.values()).reduce((sum, reading) => sum + reading.power, 0),
                    inverterCount: data.inverters.size,
                }))
                .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
        } else if (request?.generationUnitType === 'day') {
            // Para day: Agregar por HORA (não por timestamp exato)
            const timeSeriesMap = new Map<string, { energy: number; power: number; inverters: Set<string>; timestamp: Date }>();

            allUnits.forEach(unit => {
                const date = new Date(unit.timestamp);
                // Agregar por hora: YYYY-MM-DD HH:00:00
                const hourKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:00:00`;

                const existing = timeSeriesMap.get(hourKey) || {
                    energy: 0,
                    power: 0,
                    inverters: new Set(),
                    timestamp: new Date(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), 0, 0)
                };
                existing.energy += unit.energy;
                existing.power += unit.power;
                existing.inverters.add(unit.inverterId);
                timeSeriesMap.set(hourKey, existing);
            });

            timeSeries = Array.from(timeSeriesMap.entries())
                .map(([_, data]) => ({
                    timestamp: data.timestamp.toISOString(),
                    energy: data.energy,
                    power: data.power,
                    inverterCount: data.inverters.size,
                }))
                .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
        } else {
            // Para month e year: Agregar por dia ou mês
            const timeSeriesMap = new Map<string, { energy: number; power: number; inverters: Set<string>; timestamp: Date }>();

            allUnits.forEach(unit => {
                const date = new Date(unit.timestamp);
                let timeKey: string;
                let aggregatedTimestamp: Date;

                if (request?.generationUnitType === 'month') {
                    // Agregar por dia
                    timeKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
                    aggregatedTimestamp = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0);
                } else {
                    // year: Agregar por mês
                    timeKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
                    aggregatedTimestamp = new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0);
                }

                const existing = timeSeriesMap.get(timeKey) || {
                    energy: 0,
                    power: 0,
                    inverters: new Set(),
                    timestamp: aggregatedTimestamp
                };
                existing.energy += unit.energy;
                existing.power += unit.power;
                existing.inverters.add(unit.inverterId);
                timeSeriesMap.set(timeKey, existing);
            });

            timeSeries = Array.from(timeSeriesMap.entries())
                .map(([timeKey, data]) => ({
                    timestamp: data.timestamp.toISOString(),
                    energy: data.energy,
                    power: data.power,
                    inverterCount: data.inverters.size,
                }))
                .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
        }

        // Calcular métricas por inversor
        const byInverter = targetInverterIds.map(inverterId => {
            const inverter = clientInverters.find(inv => inv.id === inverterId)!;
            const inverterUnits = allUnits.filter(unit => unit.inverterId === inverterId);

            let invTotalEnergy = 0;
            if (request?.generationUnitType === 'real_time') {
                invTotalEnergy = inverterUnits.length > 0 ? Math.max(...inverterUnits.map(u => u.energy)) : 0;
            } else {
                invTotalEnergy = inverterUnits.reduce((sum, unit) => sum + unit.energy, 0);
            }
            const invTotalPower = inverterUnits.reduce((sum, unit) => sum + unit.power, 0);
            const invPeakPower = inverterUnits.reduce((max, unit) => Math.max(max, unit.power), 0);

            const lastUnit = inverterUnits.sort((a, b) =>
                new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
            )[0];

            return {
                inverterId: inverter.id,
                inverterName: inverter.name,
                provider: inverter.provider,
                totalEnergy: invTotalEnergy,
                totalPower: invTotalPower,
                averageEnergy: inverterUnits.length > 0 ? invTotalEnergy / inverterUnits.length : 0,
                averagePower: inverterUnits.length > 0 ? invTotalPower / inverterUnits.length : 0,
                peakPower: invPeakPower,
                dataPoints: inverterUnits.length,
                lastUpdate: lastUnit?.timestamp.toISOString(),
            };
        });

        // Calcular métricas por tipo
        const byType: any = {};
        const types: GenerationUnitType[] = ['real_time', 'day', 'month', 'year'];

        types.forEach(type => {
            const typeUnits = allUnits.filter(unit => unit.generationUnitType === type);
            if (typeUnits.length > 0) {
                let typeTotalEnergy = 0;
                if (type === 'real_time') {
                    const maxEnergyByInverter = new Map<string, number>();
                    typeUnits.forEach(unit => {
                        const current = maxEnergyByInverter.get(unit.inverterId) || 0;
                        if (unit.energy > current) {
                            maxEnergyByInverter.set(unit.inverterId, unit.energy);
                        }
                    });
                    typeTotalEnergy = Array.from(maxEnergyByInverter.values()).reduce((sum, e) => sum + e, 0);
                } else {
                    typeTotalEnergy = typeUnits.reduce((sum, unit) => sum + unit.energy, 0);
                }

                byType[type] = {
                    totalEnergy: typeTotalEnergy,
                    totalPower: typeUnits.reduce((sum, unit) => sum + unit.power, 0),
                    dataPoints: typeUnits.length,
                };
            }
        });

        // Calcular comparação com período anterior (se houver filtro de data)
        let comparison: any = undefined;
        if (request?.startDate && request?.endDate) {
            const start = new Date(request.startDate);
            const end = new Date(request.endDate);
            const previousStart = previousPeriodStart(start, end);
            const previousEnd = start;

            const previousUnits = await this.generationUnitRepository.findByInverterIds(
                targetInverterIds,
                {
                    generationUnitType: request?.generationUnitType,
                    startDate: previousStart,
                    // Original filter uses timestamp < previousEnd (exclusive).
                    // Prisma lte is inclusive, so subtract 1ms for equivalent behavior.
                    endDate: new Date(previousEnd.getTime() - 1),
                }
            );

            let previousTotalEnergy = 0;
            if (request?.generationUnitType === 'real_time') {
                const maxEnergyByInverter = new Map<string, number>();
                previousUnits.forEach(unit => {
                    const current = maxEnergyByInverter.get(unit.inverterId) || 0;
                    if (unit.energy > current) {
                        maxEnergyByInverter.set(unit.inverterId, unit.energy);
                    }
                });
                previousTotalEnergy = Array.from(maxEnergyByInverter.values()).reduce((sum, e) => sum + e, 0);
            } else {
                previousTotalEnergy = previousUnits.reduce((sum, unit) => sum + unit.energy, 0);
            }
            const previousTotalPower = previousUnits.reduce((sum, unit) => sum + unit.power, 0);

            const energyChange = previousTotalEnergy > 0
                ? ((totalEnergy - previousTotalEnergy) / previousTotalEnergy) * 100
                : 0;
            const powerChange = previousTotalPower > 0
                ? ((totalPower - previousTotalPower) / previousTotalPower) * 100
                : 0;

            comparison = {
                previousPeriod: {
                    totalEnergy: previousTotalEnergy,
                    totalPower: previousTotalPower,
                    dataPoints: previousUnits.length,
                },
                percentageChange: {
                    energy: energyChange,
                    power: powerChange,
                },
            };
        }

        // Contar filtros aplicados
        const appliedFilters = [
            request?.generationUnitType,
            request?.inverterIds && request.inverterIds.length > 0,
            request?.startDate,
            request?.endDate,
        ].filter(Boolean).length;

        return GetDashboardAnalyticsResponseSchema.parse({
            overview: {
                totalEnergy,
                totalPower,
                averageEnergy,
                averagePower,
                peakPower: peakPowerUnit.power,
                peakPowerTimestamp: peakPowerUnit.timestamp?.toISOString(),
                totalInverters: targetInverterIds.length,
                activeInverters: activeInverterIds.size,
                totalDataPoints: allUnits.length,
            },
            timeSeries,
            byInverter,
            byType,
            comparison,
            filters: {
                generationUnitType: request?.generationUnitType,
                inverterIds: request?.inverterIds,
                startDate: request?.startDate,
                endDate: request?.endDate,
                appliedFilters,
            },
        });
    }

    private createEmptyResponse(request?: GetDashboardAnalyticsRequest): GetDashboardAnalyticsResponse {
        const appliedFilters = [
            request?.generationUnitType,
            request?.inverterIds && request.inverterIds.length > 0,
            request?.startDate,
            request?.endDate,
        ].filter(Boolean).length;

        return {
            overview: {
                totalEnergy: 0,
                totalPower: 0,
                averageEnergy: 0,
                averagePower: 0,
                peakPower: 0,
                totalInverters: 0,
                activeInverters: 0,
                totalDataPoints: 0,
            },
            timeSeries: [],
            byInverter: [],
            byType: {},
            filters: {
                generationUnitType: request?.generationUnitType,
                inverterIds: request?.inverterIds,
                startDate: request?.startDate,
                endDate: request?.endDate,
                appliedFilters,
            },
        };
    }
}
