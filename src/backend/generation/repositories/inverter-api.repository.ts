import { InverterModel } from "../models/inverter.model"
import { ProviderPlant } from "../models/provider-plant.model"

/** Ponto da curva de potência do dia informada pelo provedor. */
export type IntradayPoint = { timestamp: Date, powerKw: number }

export abstract class InverterApiRepository {
    constructor(protected data?: InverterModel) { }

    setInverterData(data: InverterModel): void {
        this.data = data
    }

    protected requireInverterData(): InverterModel {
        if (!this.data) {
            throw new Error('Inverter context is required for this operation')
        }
        return this.data
    }

    abstract getRealTimeGeneration(): Promise<{ power: number, energy: number }>
    abstract getGenerationByDay(): Promise<number>
    abstract getGenerationByMonth(): Promise<number>
    abstract getGenerationByYear(): Promise<number>
    abstract getGenerationByInterval(): Promise<number>
    abstract listPlants(): Promise<ProviderPlant[]>

    /**
     * Curva de potência do dia (pontos de 5–10 min), quando o provedor expõe. Permite que um
     * sync a cada 30 min grave todos os pontos intermediários. Padrão: sem curva.
     */
    /** Quando o portal do fabricante recebeu dados do inversor pela última vez (null = não informa). */
    async getLastDataAt(): Promise<Date | null> {
        return null
    }

    async getIntradayCurve(_date: Date): Promise<IntradayPoint[]> {
        return []
    }

    // ------------------------------------------------------------------ histórico (backfill)
    // Provedor que expõe histórico sobrescreve supportsHistory() e os métodos abaixo.
    // getYearlyHistory é opcional: sem ele o backfill soma os meses.

    supportsHistory(): boolean {
        return false
    }

    /** Geração por ano desde o início da usina (kWh). */
    async getYearlyHistory(): Promise<Array<{ year: number, energyKwh: number }>> {
        throw new UnsupportedHistoryError(`${this.constructor.name}: histórico anual não suportado`)
    }

    /** Geração por mês de um ano (kWh). */
    async getMonthlyHistory(_year: number): Promise<Array<{ month: number, energyKwh: number }>> {
        throw new UnsupportedHistoryError(`${this.constructor.name}: histórico mensal não suportado`)
    }

    /** Geração por dia de um mês (kWh). */
    async getDailyHistory(_year: number, _month: number): Promise<Array<{ day: number, energyKwh: number }>> {
        throw new UnsupportedHistoryError(`${this.constructor.name}: histórico diário não suportado`)
    }
}

export class UnsupportedHistoryError extends Error {
    constructor(message: string) {
        super(message)
        this.name = 'UnsupportedHistoryError'
    }
}