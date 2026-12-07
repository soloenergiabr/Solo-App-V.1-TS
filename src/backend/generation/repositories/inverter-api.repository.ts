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
}