import { InverterRepository } from "../repositories/inverter.repository";
import { GenerationUnitRepository } from "../repositories/generation-unit.repository";
import { InverterService } from "./inverter.service";
import { GenerationAnalyticsService } from "./generation-analytics.service";
import { InverterModel } from "../models/inverter.model";
import { solarmanMinSyncIntervalMs } from "../repositories/implementations/solarman.inverter-api.repository";

// Types for the orchestrator service
import type {
    CreateInverterRequest,
    CreateInverterResponse
} from "../use-cases/create-inverter.use-case";

import type {
    GetInvertersResponse
} from "../use-cases/get-inverters.use-case";

import type {
    GetInverterByIdRequest,
    GetInverterByIdResponse
} from "../use-cases/get-inverter-by-id.use-case";

import type {
    CreateGenerationUnitRequest,
    CreateGenerationUnitResponse
} from "../use-cases/create-generation-unit.use-case";

import type {
    GetGenerationUnitsByInverterIdRequest,
    GetGenerationUnitsByInverterIdResponse
} from "../use-cases/get-generation-units-by-inverter-id.use-case";

import type {
    CalculateTotalEnergyGeneratedRequest,
    CalculateTotalEnergyGeneratedResponse
} from "../use-cases/calculate-total-energy-generated.use-case";

import type {
    GetLatestGenerationDataRequest,
    GetLatestGenerationDataResponse
} from "../use-cases/get-latest-generation-data.use-case";

import type {
    SyncInverterGenerationDataRequest,
    SyncInverterGenerationDataResponse
} from "../use-cases/sync-inverter-generation-data.use-case";

import type {
    GetDashboardAnalyticsRequest,
    GetDashboardAnalyticsResponse
} from "../use-cases/get-dashboard-analytics.use-case";

import { UserContext } from "@/backend/auth/models/user-context.model";

/**
 * Minimum time (ms) between syncs per provider.
 * Providers not listed here are synced on every call.
 * Hoymiles uses a reverse-engineered unofficial API — 15 min avoids rate limiting.
 */
const PROVIDER_MIN_SYNC_INTERVAL_MS: Record<string, number | (() => number)> = {
    hoymiles: 15 * 60 * 1000,
    // Solarman (API interna do portal): 30 min de dia, 2 h à noite.
    solarman: solarmanMinSyncIntervalMs,
};

function resolveMinSyncInterval(provider: string): number | undefined {
    const value = PROVIDER_MIN_SYNC_INTERVAL_MS[provider];
    return typeof value === 'function' ? value() : value;
}

/**
 * Main orchestrator service that coordinates between specialized services
 * This service acts as a facade for the generation domain
 */
export class GenerationService {
    private inverterService: InverterService;
    private generationAnalyticsService: GenerationAnalyticsService;

    constructor(
        private inverterRepository: InverterRepository,
        private generationUnitRepository: GenerationUnitRepository
    ) {
        this.inverterService = new InverterService(inverterRepository);
        this.generationAnalyticsService = new GenerationAnalyticsService(
            inverterRepository,
            generationUnitRepository
        );
    }

    // Inverter operations - delegate to InverterService
    async createInverter(request: CreateInverterRequest, userContext: UserContext): Promise<CreateInverterResponse> {
        return await this.inverterService.createInverter(request, userContext);
    }

    async getInverters(userContext: UserContext): Promise<GetInvertersResponse> {
        return await this.inverterService.getInverters(userContext);
    }

    async getInverterById(request: GetInverterByIdRequest, userContext: UserContext): Promise<GetInverterByIdResponse> {
        return await this.inverterService.getInverterById(request, userContext);
    }

    // Generation unit operations - delegate to GenerationAnalyticsService
    async createGenerationUnit(request: CreateGenerationUnitRequest, userContext: UserContext): Promise<CreateGenerationUnitResponse> {
        return await this.generationAnalyticsService.createGenerationUnit(request, userContext);
    }

    async getGenerationUnitsByInverterId(request: GetGenerationUnitsByInverterIdRequest, userContext: UserContext): Promise<GetGenerationUnitsByInverterIdResponse> {
        return await this.generationAnalyticsService.getGenerationUnitsByInverterId(request, userContext);
    }

    // Business logic operations - delegate to GenerationAnalyticsService
    async syncInverterData(request: SyncInverterGenerationDataRequest): Promise<SyncInverterGenerationDataResponse> {
        return await this.generationAnalyticsService.syncInverterGenerationData(request);
    }

    async calculateTotalEnergyGenerated(request: CalculateTotalEnergyGeneratedRequest, userContext: UserContext): Promise<CalculateTotalEnergyGeneratedResponse> {
        return await this.generationAnalyticsService.calculateTotalEnergyGenerated(request, userContext);
    }

    async getLatestGenerationData(request: GetLatestGenerationDataRequest, userContext: UserContext): Promise<GetLatestGenerationDataResponse> {
        return await this.generationAnalyticsService.getLatestGenerationData(request, userContext);
    }

    async getDashboardAnalytics(request: GetDashboardAnalyticsRequest, userContext: UserContext): Promise<GetDashboardAnalyticsResponse> {
        return await this.generationAnalyticsService.getDashboardAnalytics(request, userContext);
    }

    // Convenience methods for complex operations
    async getCompleteInverterAnalytics({ inverterId, userContext, startDate, endDate }: { inverterId?: string, userContext: UserContext, startDate?: string, endDate?: string }) {
        // Se inverterId não for fornecido, buscar analytics de todos os inversores do cliente
        if (!inverterId) {
            return await this.getCompleteClientAnalytics({ userContext, startDate, endDate });
        }

        const [inverter, generationUnits, totalEnergy, latestData] = await Promise.all([
            this.getInverterById({ inverterId }, userContext),
            this.getGenerationUnitsByInverterId({
                inverterId,
                startDate,
                endDate
            }, userContext),
            this.calculateTotalEnergyGenerated({
                inverterId,
                startDate,
                endDate
            }, userContext),
            this.getLatestGenerationData({ inverterId }, userContext)
        ]);

        return {
            inverter: inverter.inverter,
            generationUnits: generationUnits.generationUnits,
            totalEnergy: totalEnergy.totalEnergy,
            latestData: latestData.latestData,
            summary: {
                totalUnits: generationUnits.count,
                period: {
                    startDate: startDate || 'all time',
                    endDate: endDate || 'all time'
                }
            }
        };
    }

    // Analytics consolidados de todos os inversores do cliente
    async getCompleteClientAnalytics({ userContext, startDate, endDate }: { userContext: UserContext, startDate?: string, endDate?: string }) {
        // Buscar todos os inversores do cliente
        const invertersResponse = await this.getInverters(userContext);
        const inverters = invertersResponse.inverters;

        if (inverters.length === 0) {
            return {
                inverters: [],
                totalEnergy: 0,
                totalPower: 0,
                summary: {
                    totalInverters: 0,
                    totalUnits: 0,
                    period: {
                        startDate: startDate || 'all time',
                        endDate: endDate || 'all time'
                    }
                },
                byInverter: []
            };
        }

        // Buscar analytics de cada inversor em paralelo
        const inverterAnalytics = await Promise.all(
            inverters.map(async (inverter) => {
                try {
                    const [generationUnits, totalEnergy, latestData] = await Promise.all([
                        this.getGenerationUnitsByInverterId({
                            inverterId: inverter.id,
                            startDate,
                            endDate
                        }, userContext),
                        this.calculateTotalEnergyGenerated({
                            inverterId: inverter.id,
                            startDate,
                            endDate
                        }, userContext),
                        this.getLatestGenerationData({ inverterId: inverter.id }, userContext)
                    ]);

                    return {
                        inverter,
                        generationUnits: generationUnits.generationUnits,
                        totalEnergy: totalEnergy.totalEnergy,
                        latestData: latestData.latestData,
                        unitsCount: generationUnits.count
                    };
                } catch (error) {
                    console.error(`Error fetching analytics for inverter ${inverter.id}:`, error);
                    return {
                        inverter,
                        generationUnits: [],
                        totalEnergy: 0,
                        latestData: null,
                        unitsCount: 0,
                        error: error instanceof Error ? error.message : 'Unknown error'
                    };
                }
            })
        );

        // Calcular totais consolidados
        const totalEnergy = inverterAnalytics.reduce((sum, analytics) => sum + analytics.totalEnergy, 0);
        const totalPower = inverterAnalytics.reduce((sum, analytics) => {
            const latestPower = analytics.latestData?.power || 0;
            return sum + latestPower;
        }, 0);
        const totalUnits = inverterAnalytics.reduce((sum, analytics) => sum + analytics.unitsCount, 0);

        return {
            inverters,
            totalEnergy,
            totalPower,
            summary: {
                totalInverters: inverters.length,
                totalUnits,
                period: {
                    startDate: startDate || 'all time',
                    endDate: endDate || 'all time'
                }
            },
            byInverter: inverterAnalytics
        };
    }

    async syncClientInvertersData(clientId: string): Promise<{ results: SyncInverterGenerationDataResponse[], errors: any[], skipped: string[] }> {
        const inverters = (await this.inverterRepository.find()).filter(inv => inv.clientId === clientId);
        const results: SyncInverterGenerationDataResponse[] = [];
        const errors: any[] = [];
        const skipped: string[] = [];

        for (const inverter of inverters) {
            try {
                const minInterval = resolveMinSyncInterval(inverter.provider);
                if (minInterval) {
                    const units = await this.generationUnitRepository.findByInverterId(inverter.id);
                    const latest = units.length > 0 ? units.reduce((latest, current) => current.timestamp > latest.timestamp ? current : latest) : null;
                    if (latest && latest.timestamp && (Date.now() - latest.timestamp.getTime()) < minInterval) {
                        skipped.push(inverter.id);
                        continue;
                    }
                }

                const result = await this.syncInverterData({ inverterId: inverter.id });
                results.push(result);
                await this.markSyncSuccess(inverter);
            } catch (error) {
                const message = error instanceof Error ? error.message : 'Unknown error';
                console.error(`[sync] Inverter ${inverter.id} (${inverter.provider}, client=${clientId}): ${message}`);
                await this.markSyncError(inverter, message);
                errors.push({
                    inverterId: inverter.id,
                    error: message
                });
            }
        }

        this.logSyncSummary(clientId, results.length, errors, skipped);
        return { results, errors, skipped };
    }

    async syncAllInvertersData(): Promise<{ results: SyncInverterGenerationDataResponse[], errors: any[], skipped: string[] }> {
        const inverters = await this.inverterRepository.find();
        const results: SyncInverterGenerationDataResponse[] = [];
        const errors: any[] = [];
        const skipped: string[] = [];

        for (const inverter of inverters) {
            try {
                const minInterval = resolveMinSyncInterval(inverter.provider);
                if (minInterval) {
                    const units = await this.generationUnitRepository.findByInverterId(inverter.id);
                    const latest = units.length > 0 ? units.reduce((latest, current) => current.timestamp > latest.timestamp ? current : latest) : null;
                    if (latest && latest.timestamp && (Date.now() - latest.timestamp.getTime()) < minInterval) {
                        skipped.push(inverter.id);
                        continue;
                    }
                }

                const result = await this.syncInverterData({ inverterId: inverter.id });
                results.push(result);
                await this.markSyncSuccess(inverter);
            } catch (error) {
                const message = error instanceof Error ? error.message : 'Unknown error';
                console.error(`[sync] Inverter ${inverter.id} (${inverter.provider}, all-clients): ${message}`);
                await this.markSyncError(inverter, message);
                errors.push({
                    inverterId: inverter.id,
                    provider: inverter.provider,
                    error: message
                });
            }
        }

        this.logSyncSummary('all-clients', results.length, errors, skipped);
        return { results, errors, skipped };
    }

    private async markSyncSuccess(inverter: InverterModel): Promise<void> {
        const now = new Date();
        inverter.lastSyncAt = now;
        inverter.lastSuccessfulSyncAt = now;
        inverter.lastSyncStatus = 'success';
        inverter.lastSyncError = undefined;
        await this.inverterRepository.update(inverter);
    }

    private async markSyncError(inverter: InverterModel, message: string): Promise<void> {
        inverter.lastSyncAt = new Date();
        inverter.lastSyncStatus = 'error';
        inverter.lastSyncError = message;
        await this.inverterRepository.update(inverter);
    }

    private logSyncSummary(clientId: string, successCount: number, errors: any[], skipped: string[]): void {
        if (errors.length === 0 && skipped.length === 0) return;

        console.log(`[sync] Client ${clientId}: ${successCount} ok, ${errors.length} errors, ${skipped.length} skipped`);
        for (const error of errors) {
            console.error(`[sync]   Error: inverter ${error.inverterId} -> ${error.error}`);
        }
    }
}
