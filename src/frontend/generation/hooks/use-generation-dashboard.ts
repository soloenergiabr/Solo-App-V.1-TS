import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuthenticatedApi } from "@/frontend/auth/hooks/useAuthenticatedApi";
import { addDays, addMonths, addWeeks, addYears, isSameDay, startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear, format } from "date-fns";
import { ptBR } from "date-fns/locale";

export interface DashboardFilters {
    generationUnitType?: 'real_time' | 'day' | 'week' | 'month' | 'year';
    inverterIds?: string[];
    currentDate?: Date; // Data atual para navegação
}

export interface DashboardAnalytics {
    overview: {
        totalEnergy: number;
        totalPower: number;
        averageEnergy: number;
        averagePower: number;
        peakPower: number;
        peakPowerTimestamp?: string;
        totalInverters: number;
        activeInverters: number;
        totalDataPoints: number;
    };
    timeSeries: Array<{
        timestamp: string;
        energy: number;
        power: number;
        inverterCount: number;
    }>;
    byInverter: Array<{
        inverterId: string;
        inverterName: string;
        provider: string;
        totalEnergy: number;
        totalPower: number;
        averageEnergy: number;
        averagePower: number;
        peakPower: number;
        dataPoints: number;
        lastUpdate?: string;
    }>;
    byType: {
        real_time?: {
            totalEnergy: number;
            totalPower: number;
            dataPoints: number;
        };
        day?: {
            totalEnergy: number;
            totalPower: number;
            dataPoints: number;
        };
        month?: {
            totalEnergy: number;
            totalPower: number;
            dataPoints: number;
        };
        year?: {
            totalEnergy: number;
            totalPower: number;
            dataPoints: number;
        };
    };
    comparison?: {
        previousPeriod?: {
            totalEnergy: number;
            totalPower: number;
            dataPoints: number;
        };
        percentageChange?: {
            energy: number;
            power: number;
        };
    };
    filters: {
        generationUnitType?: string;
        inverterIds?: string[];
        startDate?: string;
        endDate?: string;
        appliedFilters: number;
    };
}

type TimeSeriesPoint = DashboardAnalytics['timeSeries'][number];
export const GENERATION_AUTO_SYNC_INTERVAL_MS = 30 * 60 * 1000;
const DASHBOARD_REFETCH_INTERVAL_MS = 60 * 1000;

/** Semana de segunda a domingo que contém `date`. */
export function getWeekRange(date: Date) {
    return {
        start: startOfWeek(date, { weekStartsOn: 1 }),
        end: endOfWeek(date, { weekStartsOn: 1 }),
    };
}

/** Soma os registros diários em exatamente 7 barras (seg–dom), com zero nos dias sem leitura. */
export function buildWeekSeries(points: TimeSeriesPoint[], weekStart: Date): TimeSeriesPoint[] {
    return Array.from({ length: 7 }, (_, i) => {
        const day = addDays(weekStart, i);
        const sameDay = points.filter((p) => isSameDay(new Date(p.timestamp), day));
        return {
            timestamp: day.toISOString(),
            energy: sameDay.reduce((sum, p) => sum + p.energy, 0),
            power: sameDay.reduce((sum, p) => sum + p.power, 0),
            inverterCount: Math.max(0, ...sameDay.map((p) => p.inverterCount)),
        };
    });
}

/** Rótulo do eixo X: hora, dia, mês ou ano conforme o período (mês/ano em UTC, que é como o agregado é salvo). */
export function chartLabel(timestamp: string, periodType: NonNullable<DashboardFilters['generationUnitType']>): string {
    const date = new Date(timestamp);
    if (periodType === 'real_time') return format(date, 'HH:mm', { locale: ptBR });
    if (periodType === 'week') return format(date, 'EEE dd/MM', { locale: ptBR });
    if (periodType === 'month') return date.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit', timeZone: 'UTC' });
    if (periodType === 'year') return String(date.getUTCFullYear());
    return format(date, 'dd/MM', { locale: ptBR });
}

export function useGenerationDashboard({ clientId }: { clientId?: string }) {
    const api = useAuthenticatedApi();
    // useAuthenticatedApi() returns a fresh object (with fresh get/post) every
    // render. Keep a ref to the latest instance so the sync effect and the
    // exposed refetch stay identity-stable instead of depending on `api`.
    const apiRef = useRef(api);
    apiRef.current = api;
    const isAuthenticated = api.isAuthenticated;
    const [syncError, setSyncError] = useState<string | null>(null);
    const [filters, setFilters] = useState<DashboardFilters>({
        generationUnitType: 'real_time',
        currentDate: new Date(),
    });

    // Calcula startDate e endDate baseado no tipo e currentDate
    const getDateRange = useCallback((type: DashboardFilters['generationUnitType'], date: Date) => {
        if (type === 'real_time') {
            return {
                startDate: startOfDay(new Date()).toISOString(),
                endDate: endOfDay(new Date()).toISOString(),
            };
        } else if (type === 'week') {
            const { start, end } = getWeekRange(date);
            return { startDate: start.toISOString(), endDate: end.toISOString() };
        } else if (type === 'day') {
            return {
                startDate: startOfMonth(date).toISOString(),
                endDate: endOfMonth(date).toISOString(),
            };
        } else if (type === 'month') {
            return {
                startDate: startOfYear(date).toISOString(),
                endDate: endOfYear(date).toISOString(),
            };
        } else if (type === 'year') {
            return {
                startDate: undefined,
                endDate: undefined,
            };
        }
        return { startDate: undefined, endDate: undefined };
    }, []);

    // Build query key that updates when filters change
    const queryKey = useMemo(() => {
        const dateRange = getDateRange(filters.generationUnitType, filters.currentDate || new Date());
        return [
            'generation-dashboard',
            filters.generationUnitType,
            filters.inverterIds?.join(',') || '',
            dateRange.startDate || '',
            dateRange.endDate || '',
            clientId || '',
        ];
    }, [filters, getDateRange, clientId]);

    // Fetch function for React Query
    const fetchDashboardAnalytics = useCallback(async (): Promise<DashboardAnalytics | null> => {
        const params = new URLSearchParams();

        if (filters.generationUnitType) {
            // Semanal reaproveita os registros diários do backend, só muda o intervalo.
            params.append('type', filters.generationUnitType === 'week' ? 'day' : filters.generationUnitType);
        }
        if (filters.inverterIds && filters.inverterIds.length > 0) {
            params.append('inverterIds', filters.inverterIds.join(','));
        }

        const dateRange = getDateRange(
            filters.generationUnitType,
            filters.currentDate || new Date()
        );

        if (dateRange.startDate) {
            params.append('startDate', dateRange.startDate);
        }
        if (dateRange.endDate) {
            params.append('endDate', dateRange.endDate);
        }
        if (clientId) {
            params.append('clientId', clientId);
        }

        const response = await api.get(`/generation/dashboard?${params.toString()}`);

        if (response.data.success) {
            const data: DashboardAnalytics = response.data.data;
            if (filters.generationUnitType === 'week' && dateRange.startDate) {
                return { ...data, timeSeries: buildWeekSeries(data.timeSeries, new Date(dateRange.startDate)) };
            }
            return data;
        }
        throw new Error(response.data.message || 'Failed to fetch dashboard analytics');
    }, [filters, getDateRange, clientId, api]);

    // Use React Query with 5 second refetch interval for real_time mode
    const {
        data: analytics,
        isLoading,
        error,
        refetch,
    } = useQuery({
        queryKey,
        queryFn: fetchDashboardAnalytics,
        enabled: api.isAuthenticated,
        refetchInterval: filters.generationUnitType === 'real_time' ? DASHBOARD_REFETCH_INTERVAL_MS : false,
        staleTime: filters.generationUnitType === 'real_time' ? 0 : 1000 * 60, // 0 for real_time, 1 min otherwise
    });

    // Admin vendo um cliente precisa dizer qual (ele nao tem cliente vinculado).
    const syncUrl = clientId ? `/generation/sync/client?clientId=${encodeURIComponent(clientId)}` : '/generation/sync/client'

    // Sync on mount (once) — guard prevents the 5s poll from re-triggering sync
    const syncedRef = useRef(false)
    const wasRealTimeRef = useRef(false)
    useEffect(() => {
        if (!isAuthenticated) return
        const isRealTime = filters.generationUnitType === 'real_time'
        const shouldSync = !syncedRef.current || (isRealTime && !wasRealTimeRef.current)
        wasRealTimeRef.current = isRealTime
        if (!shouldSync) return
        syncedRef.current = true
        apiRef.current.post(syncUrl)
            .then((res) => {
                if (!res.data.success) {
                    setSyncError(res.data.message || 'Erro ao sincronizar dados de geração')
                    return
                }

                const errorCount = res.data.data?.errors?.length ?? 0
                if (errorCount > 0) {
                    setSyncError(`${errorCount} inversor(es) falharam na sincronização.`)
                    return
                }

                setSyncError(null)
            })
            .catch((err) => console.error('[geracao] sync on mount failed', err))
            .finally(() => { refetch() })
    }, [isAuthenticated, filters.generationUnitType, refetch, syncUrl])

    // Keep the day's power curve receiving real provider readings while the
    // dashboard stays open. Hoymiles has a server-side 15-minute guard; this
    // cadence respects it and does not manufacture intermediate points.
    useEffect(() => {
        if (!isAuthenticated || filters.generationUnitType !== 'real_time') return

        let active = true
        const interval = window.setInterval(async () => {
            if (document.visibilityState !== 'visible') return

            try {
                const response = await apiRef.current.post(syncUrl)
                const errors = response.data?.data?.errors ?? []
                if (!response.data?.success || errors.length > 0) {
                    if (active) setSyncError(response.data?.message || `${errors.length} inversor(es) falharam na sincronização.`)
                } else if (active) {
                    setSyncError(null)
                }
            } catch (syncFailure) {
                console.error('[geracao] scheduled sync failed', syncFailure)
                if (active) setSyncError('Falha ao atualizar as leituras do inversor.')
            } finally {
                if (active) await refetch()
            }
        }, GENERATION_AUTO_SYNC_INTERVAL_MS)

        return () => {
            active = false
            window.clearInterval(interval)
        }
    }, [isAuthenticated, filters.generationUnitType, refetch, syncUrl])

    // Manual refresh also triggers a fresh sync
    const refetchWithSync = useCallback(async () => {
        try {
            const res = await apiRef.current.post(syncUrl)
            if (!res.data.success) {
                setSyncError(res.data.message || 'Erro ao sincronizar dados de geração')
            } else {
                const errorCount = res.data.data?.errors?.length ?? 0
                setSyncError(errorCount > 0 ? `${errorCount} inversor(es) falharam na sincronização.` : null)
            }
        } catch (e) {
            console.error('[geracao] manual sync failed', e)
            setSyncError('Erro de rede ao sincronizar dados de geração')
        }
        return refetch()
    }, [refetch, syncUrl])

    const updateFilters = useCallback((newFilters: Partial<DashboardFilters>) => {
        setFilters(prev => ({ ...prev, ...newFilters }));
    }, []);

    const clearFilters = useCallback(() => {
        setFilters({
            generationUnitType: 'real_time',
            currentDate: new Date(),
        });
    }, []);

    // Navegação de período
    const goToPreviousPeriod = useCallback(() => {
        setFilters(prev => {
            const currentDate = prev.currentDate || new Date();
            let newDate: Date;

            if (prev.generationUnitType === 'week') {
                newDate = addWeeks(currentDate, -1);
            } else if (prev.generationUnitType === 'day') {
                newDate = addMonths(currentDate, -1);
            } else if (prev.generationUnitType === 'month') {
                newDate = addYears(currentDate, -1);
            } else {
                newDate = currentDate;
            }

            return { ...prev, currentDate: newDate };
        });
    }, []);

    const goToNextPeriod = useCallback(() => {
        setFilters(prev => {
            const currentDate = prev.currentDate || new Date();
            let newDate: Date;

            if (prev.generationUnitType === 'week') {
                newDate = addWeeks(currentDate, 1);
            } else if (prev.generationUnitType === 'day') {
                newDate = addMonths(currentDate, 1);
            } else if (prev.generationUnitType === 'month') {
                newDate = addYears(currentDate, 1);
            } else {
                newDate = currentDate;
            }

            return { ...prev, currentDate: newDate };
        });
    }, []);

    const goToToday = useCallback(() => {
        setFilters(prev => ({ ...prev, currentDate: new Date() }));
    }, []);

    // Formatar período atual para exibição
    const getCurrentPeriodLabel = useCallback(() => {
        const date = filters.currentDate || new Date();
        const type = filters.generationUnitType;

        if (type === 'real_time') {
            return 'Tempo Real - Hoje';
        } else if (type === 'week') {
            const { start, end } = getWeekRange(date);
            return `Semana de ${format(start, 'dd/MM')} a ${format(end, 'dd/MM/yyyy')}`;
        } else if (type === 'day') {
            return format(date, "MMMM 'de' yyyy", { locale: ptBR });
        } else if (type === 'month') {
            return format(date, "yyyy", { locale: ptBR });
        } else if (type === 'year') {
            return 'Todos os Anos';
        }
        return '';
    }, [filters]);

    return {
        analytics: analytics ?? null,
        isLoading,
        error: error ? (error as Error).message : null,
        syncError,
        filters,
        updateFilters,
        clearFilters,
        refetch: refetchWithSync,
        fetchDashboardAnalytics,
        goToPreviousPeriod,
        goToNextPeriod,
        goToToday,
        getCurrentPeriodLabel,
    };
}
