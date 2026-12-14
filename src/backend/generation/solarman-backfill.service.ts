import { backfillInverterHistory, HistoryBackfillResult } from "./history-backfill.service"
import { InverterModel } from "./models/inverter.model"

export type SolarmanBackfillResult = HistoryBackfillResult

/** Provedores na nuvem Solarman (mesma API de histórico). */
export const SOLARMAN_FAMILY = ['solarman', 'csi']

/**
 * Histórico Solarman → generation_unit. Hoje é só o backfill genérico
 * (history-backfill.service.ts) restrito à família Solarman, que tem histórico anual.
 */
export async function backfillSolarmanHistory(
    inverter: InverterModel,
    { dailyMonths = 12, now = new Date() }: { dailyMonths?: number, now?: Date } = {}
): Promise<SolarmanBackfillResult> {
    if (!SOLARMAN_FAMILY.includes(inverter.provider)) {
        throw new Error(`Backfill Solarman só vale para provider=${SOLARMAN_FAMILY.join('|')} (recebido ${inverter.provider})`)
    }
    return backfillInverterHistory(inverter, { dailyMonths, now })
}
