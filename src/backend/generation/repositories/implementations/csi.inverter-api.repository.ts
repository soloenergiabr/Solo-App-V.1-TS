import axios, { AxiosRequestConfig } from "axios"
import { createHmac } from "node:crypto"
import { InverterModel } from "../../models/inverter.model"
import { ProviderAlert, ProviderPlant, ProviderPlantStatus } from "../../models/provider-plant.model"
import { InverterApiRepository, IntradayPoint } from "../inverter-api.repository"

/**
 * CSI Solar (Canadian Solar) — CSI SmartEnergy (smartenergy.csisolar.com, app "Smart Energy").
 *
 * É ESTA a plataforma onde estão os dados das usinas CSI. O portal CSI CloudPro
 * (webmonitoring-gl.csisolar.com, white-label Solarman) mostra outras usinas, sem logger.
 *
 * API interna do portal web (somente leitura): https://sep-api.csisolar.com/api
 *  - Login: POST /ups/user/login { username, password: hex(HMAC-SHA512(senha, chave fixa do portal)), region }
 *  - Carteira: POST /bps/plant/page { currentPage, pageSize, data: {} } → por usina: potência ao vivo,
 *    kWh dia/mês/ano/total, status, última leitura e a curva de 5 min do dia (powerItems).
 *  - Alertas: POST /bps/plant/getPlantAlertPage.
 *
 * Estratégia anti-bloqueio: token em memória (renova só em 401), carteira inteira em um snapshot
 * de 25 min compartilhado por todos os inversores (um ciclo de sync ≈ 1 chamada), fila serial
 * com 1,5–3 s de intervalo e backoff em 403/429/5xx. A conta trava após poucas senhas erradas:
 * nunca repetir login em loop.
 *
 * IDs de usina têm 19 dígitos: a resposta é lida como texto e inteiros longos viram string
 * antes do JSON.parse (senão perdem precisão).
 *
 * providerId do inversor = plantId. Credenciais: inversor (providerApiKey/Secret, providerUrl)
 * ou CSI_ACCOUNT / CSI_PASSWORD / CSI_API_URL / CSI_REGION (GLOBAL padrão; CHINA, EUROPE).
 */

export type CsiPlant = {
    plantId?: string
    plantName?: string | null
    capacity?: number | null // kWp
    realTimePower?: number | null
    realTimePowerUnit?: string | null // kW | W | MW
    dayElectric?: number | null
    dayElectricUnit?: string | null // 度 = kWh
    monthElectric?: number | null
    monthElectricUnit?: string | null
    yearElectric?: number | null
    yearElectricUnit?: string | null
    totalElectric?: number | null
    totalElectricUnit?: string | null
    status?: number | null // 1 online, 2 offline, 3 alarme
    statusName?: string | null
    lastReportTimeOrigin?: string | null // "YYYY-MM-DD HH:mm:ss" em UTC
    timeZone?: string | null
    fullAddress?: string | null
    createTime?: string | null
    powerItems?: Array<{ ts1?: string, power1?: number | null }> | null // hora local da usina, kW
}

type CachedToken = { token: string, expiresAt: number }
type CachedSnapshot = { fetchedAt: number, plants: CsiPlant[] }

const DEFAULT_CSI_URL = 'https://sep-api.csisolar.com/api'
const DEFAULT_TIMEZONE = 'America/Fortaleza'
/** Chave fixa do portal web (dfa9 no bundle) para o hash da senha. */
const PASSWORD_HMAC_KEY = 'b06c75b58d1701ff470119a4114f8b45'
const PAGE_SIZE = 50
const SNAPSHOT_TTL_MS = 25 * 60 * 1000
const TOKEN_FALLBACK_TTL_MS = 12 * 60 * 60 * 1000
/** Leitura com mais de 1h é antiga: potência ao vivo = 0. */
const LIVE_STALE_MS = 60 * 60 * 1000

const tokenCache = new Map<string, CachedToken>()
const snapshotCache = new Map<string, CachedSnapshot>()
const inflightSnapshots = new Map<string, Promise<CsiPlant[]>>()
let requestQueue: Promise<unknown> = Promise.resolve()
let lastRequestAt = 0

/** Só para testes. */
export function resetCsiStateForTests(): void {
    tokenCache.clear()
    snapshotCache.clear()
    inflightSnapshots.clear()
    requestQueue = Promise.resolve()
    lastRequestAt = 0
}

export function hashCsiPassword(password: string): string {
    return createHmac('sha512', PASSWORD_HMAC_KEY).update(password, 'utf8').digest('hex')
}

/** Converte inteiros com 16+ dígitos em string antes do JSON.parse (IDs de 19 dígitos). */
export function parseCsiJson(text: unknown): any {
    if (typeof text !== 'string') return text
    if (!text) return {}
    return JSON.parse(text.replace(/([:\[,]\s*)(-?\d{16,})(?=\s*[,\]}])/g, '$1"$2"'))
}

export class CsiInverterApiRepository extends InverterApiRepository {
    constructor(data?: InverterModel) { super(data) }

    // ------------------------------------------------------------------ geração

    async getRealTimeGeneration(): Promise<{ power: number, energy: number }> {
        const plant = await this.findPlant()
        return { power: this.livePowerKw(plant), energy: this.todayEnergyKwh(plant) }
    }

    override async getLastDataAt(): Promise<Date | null> {
        return utcDate((await this.findPlant()).lastReportTimeOrigin)
    }

    async getGenerationByDay(): Promise<number> {
        return this.todayEnergyKwh(await this.findPlant())
    }

    async getGenerationByMonth(): Promise<number> {
        const plant = await this.findPlant()
        return this.reportedThisMonth(plant) ? energyKwh(plant.monthElectric, plant.monthElectricUnit) : 0
    }

    async getGenerationByYear(): Promise<number> {
        const plant = await this.findPlant()
        return this.reportedThisYear(plant) ? energyKwh(plant.yearElectric, plant.yearElectricUnit) : 0
    }

    async getGenerationByInterval(): Promise<number> {
        return this.livePowerKw(await this.findPlant())
    }

    /** Curva de 5 min: vem junto com a carteira, só para o dia corrente da usina. */
    override async getIntradayCurve(date: Date): Promise<IntradayPoint[]> {
        const plant = await this.findPlant()
        const tz = plant.timeZone || this.timezone()
        if (localDay(date, tz) !== localDay(new Date(), tz)) return []
        return (plant.powerItems ?? [])
            .filter(p => typeof p?.ts1 === 'string' && localDay(new Date(), tz) === p.ts1.slice(0, 10))
            .map(p => ({ timestamp: zonedToUtc(p.ts1 as string, tz), powerKw: Math.max(0, toNumber(p.power1)) }))
            .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())
    }

    async listPlants(): Promise<ProviderPlant[]> {
        const plants = await this.getSnapshot({ force: true })
        return plants.filter(p => p.plantId).map(p => ({
            id: String(p.plantId),
            name: (p.plantName ?? 'Usina sem nome').trim(),
            capacityKw: toNumber(p.capacity) || undefined,
            totalEnergy: energyKwh(p.totalElectric, p.totalElectricUnit),
            status: mapStatus(p.status),
            location: p.fullAddress ? { address: p.fullAddress } : undefined,
            updatedAt: utcDate(p.lastReportTimeOrigin) ?? undefined,
        }))
    }

    /** Alertas da carteira inteira em chamada paginada (nunca usina por usina). */
    async listActiveAlerts(maxPages = 5): Promise<ProviderAlert[]> {
        const alerts: ProviderAlert[] = []
        for (let currentPage = 1; currentPage <= maxPages; currentPage++) {
            const page = await this.request<{ records?: any[], totalCount?: number | string }>('/bps/plant/getPlantAlertPage', {
                currentPage, pageSize: PAGE_SIZE,
                data: { plantId: null, status: null, startTimeFrom: null, startTimeTo: null },
            })
            const records = page?.records ?? []
            for (const a of records) {
                if (isRecovered(a)) continue
                alerts.push({
                    plantId: String(a?.plantId ?? ''),
                    stationName: a?.plantName ?? undefined,
                    deviceSn: a?.deviceSn ?? a?.sn ?? undefined,
                    deviceType: a?.deviceTypeName ?? a?.deviceType ?? undefined,
                    code: a?.alertCode != null ? String(a.alertCode) : (a?.code != null ? String(a.code) : undefined),
                    message: String(a?.alertName ?? a?.alertContent ?? a?.content ?? 'Alerta'),
                    level: typeof a?.level === 'number' ? a.level : (typeof a?.alertLevel === 'number' ? a.alertLevel : undefined),
                    alertTime: utcDate(a?.startTimeOrigin) ?? utcDate(a?.startTime) ?? undefined,
                })
            }
            if (records.length === 0 || currentPage * PAGE_SIZE >= toNumber(page?.totalCount)) break
        }
        return alerts
    }

    // ------------------------------------------------------------------ snapshot

    private async findPlant(): Promise<CsiPlant> {
        const providerId = this.getProviderId()
        const plant = (await this.getSnapshot()).find(p => String(p.plantId) === providerId)
        if (!plant) throw new Error(`Usina CSI ${providerId} não encontrada na conta (inversor ${this.data?.id ?? 'desconhecido'})`)
        return plant
    }

    private async getSnapshot({ force = false } = {}): Promise<CsiPlant[]> {
        const key = this.cacheKey()
        const cached = snapshotCache.get(key)
        if (!force && cached && Date.now() - cached.fetchedAt < SNAPSHOT_TTL_MS) return cached.plants

        const inflight = inflightSnapshots.get(key)
        if (inflight) return inflight

        const promise = this.fetchAllPlants()
            .then(plants => {
                snapshotCache.set(key, { fetchedAt: Date.now(), plants })
                return plants
            })
            .finally(() => inflightSnapshots.delete(key))
        inflightSnapshots.set(key, promise)
        return promise
    }

    private async fetchAllPlants(): Promise<CsiPlant[]> {
        const all: CsiPlant[] = []
        for (let currentPage = 1; currentPage <= 40; currentPage++) {
            const page = await this.request<{ records?: CsiPlant[], totalPages?: number | string }>(
                '/bps/plant/page', { currentPage, pageSize: PAGE_SIZE, data: {} }
            )
            const records = page?.records ?? []
            all.push(...records)
            if (records.length === 0 || currentPage >= toNumber(page?.totalPages)) break
        }
        return all
    }

    // ------------------------------------------------------------------ HTTP

    private async request<T>(path: string, body: unknown, retried = false): Promise<T> {
        const token = await this.ensureToken()
        const config: AxiosRequestConfig = {
            method: 'POST',
            url: `${this.baseUrl()}${path}`,
            data: body,
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}`, 'Accept-Language': 'en-US' },
            responseType: 'text',
            transformResponse: [parseCsiJson],
            timeout: 30_000,
        }

        let payload: { code?: number | string, msg?: string, data?: T }
        try {
            payload = (await this.throttled(() => this.withBackoff(() => axios(config)))).data ?? {}
        } catch (error) {
            if (axios.isAxiosError(error) && error.response?.status === 401 && !retried) {
                tokenCache.delete(this.cacheKey())
                return this.request<T>(path, body, true)
            }
            throw this.wrapError(error, `POST ${path}`)
        }

        if (String(payload.code) === '401' && !retried) {
            tokenCache.delete(this.cacheKey())
            return this.request<T>(path, body, true)
        }
        if (String(payload.code) !== '200') {
            throw new Error(`CSI ${path} falhou (code ${payload.code}): ${payload.msg ?? ''}`)
        }
        return payload.data as T
    }

    private async ensureToken(): Promise<string> {
        const key = this.cacheKey()
        const cached = tokenCache.get(key)
        if (cached && Date.now() < cached.expiresAt) return cached.token

        const { account, password } = this.getCredentials()
        try {
            const response = await this.throttled(() => this.withBackoff(() => axios.post(
                `${this.baseUrl()}/ups/user/login`,
                { username: account, password: hashCsiPassword(password), region: this.region() },
                { headers: { 'Content-Type': 'application/json' }, responseType: 'text', transformResponse: [parseCsiJson], timeout: 30_000 }
            )))
            const data = response.data ?? {}
            const token = data?.data?.token
            if (String(data.code) !== '200' || !token) {
                throw new Error(`CSI login recusado (code ${data.code}): ${data.msg ?? ''}`)
            }
            tokenCache.set(key, { token, expiresAt: jwtExpiry(token) ?? Date.now() + TOKEN_FALLBACK_TTL_MS })
            return token
        } catch (error) {
            throw this.wrapError(error, 'login')
        }
    }

    private throttled<R>(fn: () => Promise<R>): Promise<R> {
        const run = async () => {
            const minGap = Number(process.env.CSI_MIN_GAP_MS ?? 1500)
            const maxGap = Number(process.env.CSI_MAX_GAP_MS ?? 3000)
            const gap = minGap + Math.random() * Math.max(0, maxGap - minGap)
            const wait = lastRequestAt + gap - Date.now()
            if (wait > 0) await sleep(wait)
            try {
                return await fn()
            } finally {
                lastRequestAt = Date.now()
            }
        }
        const next = requestQueue.then(run, run)
        requestQueue = next.catch(() => undefined)
        return next
    }

    private async withBackoff<R>(fn: () => Promise<R>, attempts = 3): Promise<R> {
        let delay = 5_000
        for (let attempt = 1; ; attempt++) {
            try {
                return await fn()
            } catch (error) {
                const status = axios.isAxiosError(error) ? error.response?.status : undefined
                const retryable = status === 403 || status === 429 || (status !== undefined && status >= 500)
                if (!retryable || attempt >= attempts) throw error
                await sleep(delay + Math.random() * 1000)
                delay *= 3
            }
        }
    }

    private wrapError(error: unknown, context: string): Error {
        if (axios.isAxiosError(error)) {
            const status = error.response?.status ?? 'unknown'
            const raw = error.response?.data
            const body = raw ? (typeof raw === 'string' ? raw : JSON.stringify(raw)).slice(0, 300) : error.message
            return new Error(`CSI ${context} falhou (${status}): ${body}`)
        }
        return error instanceof Error ? error : new Error(String(error))
    }

    // ------------------------------------------------------------------ mapeamento

    private livePowerKw(plant: CsiPlant): number {
        const last = utcDate(plant.lastReportTimeOrigin)
        if (!last || Date.now() - last.getTime() > LIVE_STALE_MS) return 0
        return Math.max(0, powerKw(plant.realTimePower, plant.realTimePowerUnit))
    }

    /** Usina offline mantém o kWh do último dia em que reportou: só vale se reportou hoje. */
    private todayEnergyKwh(plant: CsiPlant): number {
        const last = utcDate(plant.lastReportTimeOrigin)
        const tz = plant.timeZone || this.timezone()
        if (!last || localDay(last, tz) !== localDay(new Date(), tz)) return 0
        return energyKwh(plant.dayElectric, plant.dayElectricUnit)
    }

    private reportedThisMonth(plant: CsiPlant): boolean {
        const last = utcDate(plant.lastReportTimeOrigin)
        const tz = plant.timeZone || this.timezone()
        return !!last && localDay(last, tz).slice(0, 7) === localDay(new Date(), tz).slice(0, 7)
    }

    private reportedThisYear(plant: CsiPlant): boolean {
        const last = utcDate(plant.lastReportTimeOrigin)
        const tz = plant.timeZone || this.timezone()
        return !!last && localDay(last, tz).slice(0, 4) === localDay(new Date(), tz).slice(0, 4)
    }

    // ------------------------------------------------------------------ config

    private getCredentials(): { account: string, password: string } {
        const account = this.data?.providerApiKey || process.env.CSI_ACCOUNT
        const password = this.data?.providerApiSecret || process.env.CSI_PASSWORD
        if (!account || !password) {
            throw new Error('Credenciais CSI não configuradas (inversor ou CSI_ACCOUNT/CSI_PASSWORD)')
        }
        return { account, password }
    }

    private region(): string {
        return process.env.CSI_REGION || 'GLOBAL'
    }

    private cacheKey(): string {
        return `${this.baseUrl()}|${this.getCredentials().account}`
    }

    private baseUrl(): string {
        const url = this.data?.providerUrl || process.env.CSI_API_URL || DEFAULT_CSI_URL
        return url.endsWith('/') ? url.slice(0, -1) : url
    }

    private timezone(): string {
        return this.data?.timezone || DEFAULT_TIMEZONE
    }

    private getProviderId(): string {
        const inverter = this.requireInverterData()
        if (!inverter.providerId) throw new Error('Inverter provider ID (plantId CSI) is not configured')
        return String(inverter.providerId).trim()
    }
}

// ---------------------------------------------------------------------- helpers

function mapStatus(status?: number | null): ProviderPlantStatus {
    switch (Number(status)) {
        case 1: return 'ACTIVE'
        case 2: return 'INACTIVE'
        case 3: return 'ERROR'
        default: return 'UNKNOWN'
    }
}

/** Alerta recuperado tem endTime (e status 3); ativo = sem horário de fim. */
function isRecovered(alert: any): boolean {
    return Boolean(alert?.endTime || alert?.endTimeOrigin) || Number(alert?.status) === 3
}

/** Unidades do portal: 度/kWh, MWh, GWh, 万度. */
function energyKwh(value: unknown, unit?: string | null): number {
    const n = toNumber(value)
    switch ((unit ?? '').trim().toLowerCase()) {
        case 'mwh': return n * 1_000
        case 'gwh': return n * 1_000_000
        case '万度': return n * 10_000
        default: return n
    }
}

function powerKw(value: unknown, unit?: string | null): number {
    const n = toNumber(value)
    switch ((unit ?? '').trim().toLowerCase()) {
        case 'w': return n / 1_000
        case 'mw': return n * 1_000
        default: return n
    }
}

/** "YYYY-MM-DD HH:mm:ss" em UTC → Date. */
function utcDate(value?: string | null): Date | null {
    if (!value || typeof value !== 'string') return null
    const d = new Date(`${value.trim().slice(0, 19).replace(' ', 'T')}Z`)
    return Number.isNaN(d.getTime()) ? null : d
}

function localDay(date: Date, timeZone: string): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone }).format(date)
}

/** "YYYY-MM-DD HH:mm:ss" na hora local do fuso → instante UTC. */
function zonedToUtc(local: string, timeZone: string): Date {
    const asUtc = new Date(`${local.slice(0, 19).replace(' ', 'T')}Z`)
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(asUtc)
    const get = (t: string) => Number(parts.find(p => p.type === t)?.value)
    const zoned = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
    return new Date(asUtc.getTime() - (zoned - asUtc.getTime()))
}

function jwtExpiry(token: string): number | null {
    try {
        const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'))
        return typeof payload?.exp === 'number' ? payload.exp * 1000 - 60 * 60 * 1000 : null
    } catch {
        return null
    }
}

function toNumber(value: unknown): number {
    if (typeof value === 'number' && Number.isFinite(value)) return value
    if (typeof value === 'string') {
        const parsed = Number.parseFloat(value.replace(/,/g, '.'))
        if (Number.isFinite(parsed)) return parsed
    }
    return 0
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
}
