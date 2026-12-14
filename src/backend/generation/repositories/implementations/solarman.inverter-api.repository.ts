import axios, { AxiosRequestConfig } from "axios"
import { createHash } from "node:crypto"
import { InverterModel } from "../../models/inverter.model"
import { ProviderAlert, ProviderPlant, ProviderPlantStatus } from "../../models/provider-plant.model"
import { InverterApiRepository, IntradayPoint } from "../inverter-api.repository"

/**
 * Solarman Business (globalpro.solarmanpv.com) — API interna do portal de instalador.
 *
 * Cobre qualquer usina monitorada pela nuvem Solarman (Deye, Sofar, Solis antigos, etc.).
 * Não usa a OpenAPI paga (appId/appSecret): autentica como o próprio portal web.
 *
 * Estratégia anti-bloqueio (a carteira inteira custa ~1 requisição por ciclo):
 *  - Um único token por conta+organização, guardado em memória do processo (validade ~60 dias),
 *    renovado só em 401.
 *  - Um "snapshot" da lista paginada de usinas (potência ao vivo, kWh do dia, total, status),
 *    compartilhado por todos os inversores Solarman durante o ciclo de sync.
 *  - Todas as requisições passam por uma fila serial com intervalo aleatório de 1,5–3 s e
 *    backoff exponencial em 403/429/5xx.
 *  - Curvas/estatísticas por usina (mês/ano) só sob demanda.
 *
 * Login: POST /oauth-s/oauth/token (grant mdc_password, form-urlencoded) com `org_id` — o
 * endpoint novo (/oauth2-s) exige captcha deslizante; este não. Sem `org_id` o token fica no
 * contexto pessoal (organizationId 0) e a busca retorna só as usinas pessoais da conta.
 */

export type SolarmanStation = {
    id?: number
    name?: string
    installedCapacity?: number | null
    generationPower?: number | null // W
    generationValue?: number | null // kWh do dia
    generationMonth?: number | null // kWh
    generationYear?: number | null // kWh
    generationTotal?: number | null // kWh
    networkStatus?: string | null // NORMAL | PARTIAL_OFFLINE | ALL_OFFLINE | NO_DEVICE
    warningStatus?: string | null
    lastUpdateTime?: number | null // epoch s
    createdDate?: number | null // epoch s
    regionTimezone?: string | null
    locationLat?: number | null
    locationLng?: number | null
    locationAddress?: string | null
    system?: string | null
    startOperatingTime?: number | null // epoch s
}

type SolarmanStatsResponse = {
    statistics?: { generationValue?: number | null }
}

export type SolarmanAlert = ProviderAlert

type SolarmanCredentials = { account: string, password: string, orgId?: string }

type CachedToken = { token: string, expiresAt: number, orgId?: string }
type CachedSnapshot = { fetchedAt: number, stations: SolarmanStation[] }

const DEFAULT_SOLARMAN_URL = 'https://globalpro.solarmanpv.com'
const DEFAULT_TIMEZONE = 'America/Fortaleza'
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const PAGE_SIZE = 100
/** Leitura com mais de 1h é considerada antiga: potência ao vivo = 0. */
const LIVE_STALE_MS = 60 * 60 * 1000

// Estado do processo, compartilhado entre instâncias (cada inversor ganha uma instância nova).
const tokenCache = new Map<string, CachedToken>()
const snapshotCache = new Map<string, CachedSnapshot>()
const inflightSnapshots = new Map<string, Promise<SolarmanStation[]>>()
/** Fila serial por host (concorrência 1 por marca: Solarman e CSI não disputam a mesma fila). */
type HostQueue = { queue: Promise<unknown>, lastRequestAt: number }
const hostQueues = new Map<string, HostQueue>()

/** Só para testes. */
export function resetSolarmanStateForTests(): void {
    tokenCache.clear()
    snapshotCache.clear()
    inflightSnapshots.clear()
    hostQueues.clear()
}

/** Validade do snapshot da lista: um pouco menor que o ciclo de sync (30 min), para cada ciclo ver dado novo. */
function snapshotTtlMs(): number {
    const override = Number(process.env.SOLARMAN_LIST_CACHE_SECONDS)
    if (Number.isFinite(override) && override > 0) return override * 1000
    return 25 * 60 * 1000
}

export class SolarmanInverterApiRepository extends InverterApiRepository {
    constructor(data?: InverterModel) { super(data) }

    // ------------------------------------------------------------------ marca (white-labels sobrescrevem)

    /** Nome usado em mensagens de erro. */
    protected brandLabel(): string { return 'Solarman' }
    /** Prefixo das variáveis de ambiente: <PREFIXO>_ACCOUNT, _PASSWORD, _ORG_ID, _API_URL. */
    protected envPrefix(): string { return 'SOLARMAN' }
    /** Portal padrão quando nem o inversor nem o env informam URL. */
    protected defaultBaseUrl(): string { return DEFAULT_SOLARMAN_URL }
    /** Campos do login que mudam por white-label (o portal Solarman usa mdc_password + mdc). */
    protected loginFields(): Record<string, string> {
        return { grant_type: 'mdc_password', mdc: 'FOREIGN_1' }
    }

    // ------------------------------------------------------------------ geração

    async getRealTimeGeneration(): Promise<{ power: number, energy: number }> {
        const station = await this.findStation()
        return {
            power: this.livePowerKw(station),
            energy: this.todayEnergyKwh(station),
        }
    }

    override async getLastDataAt(): Promise<Date | null> {
        const station = await this.findStation()
        return station.lastUpdateTime ? new Date(station.lastUpdateTime * 1000) : null
    }

    async getGenerationByDay(): Promise<number> {
        return this.todayEnergyKwh(await this.findStation())
    }

    async getGenerationByMonth(): Promise<number> {
        const now = this.nowInTimezone()
        const response = await this.request<SolarmanStatsResponse>(
            'GET',
            `/maintain-s/history/power/${this.getProviderId()}/stats/month`,
            { params: { year: now.year, month: now.month } }
        )
        return this.toNumber(response?.statistics?.generationValue)
    }

    async getGenerationByYear(): Promise<number> {
        const now = this.nowInTimezone()
        const response = await this.request<SolarmanStatsResponse>(
            'GET',
            `/maintain-s/history/power/${this.getProviderId()}/stats/year`,
            { params: { year: now.year } }
        )
        return this.toNumber(response?.statistics?.generationValue)
    }

    async getGenerationByInterval(): Promise<number> {
        return this.livePowerKw(await this.findStation())
    }

    /** Curva de potência do dia em pontos de 5 min (1 chamada). Datas no fuso da usina. */
    override async getIntradayCurve(date: Date): Promise<IntradayPoint[]> {
        const [year, month, day] = new Intl.DateTimeFormat('en-CA', { timeZone: this.timezone() })
            .format(date).split('-').map(Number)
        const response = await this.request<{ records?: Array<{ dateTime?: number, generationPower?: number | null }> }>(
            'GET',
            `/maintain-s/history/power/${this.getProviderId()}/record`,
            { params: { year, month, day } }
        )
        return (response?.records ?? [])
            .filter(r => typeof r?.dateTime === 'number' && r.dateTime > 0)
            .map(r => ({ timestamp: new Date(Number(r.dateTime) * 1000), powerKw: this.toNumber(r.generationPower) / 1000 }))
            .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())
    }

    async listPlants(): Promise<ProviderPlant[]> {
        const stations = await this.getStationsSnapshot({ force: true })
        return stations.map(station => this.mapPlant(station))
    }

    /**
     * Alertas ativos de TODAS as usinas da organização em uma única chamada paginada
     * (nunca usina por usina). Cruzar com o inversor por `plantId` (= providerId).
     */
    async listActiveAlerts(maxPages = 5): Promise<SolarmanAlert[]> {
        const alerts: SolarmanAlert[] = []
        for (let page = 1; page <= maxPages; page++) {
            const response = await this.request<{ total?: number, data?: any[] }>(
                'POST',
                '/maintain-s/operating/alert/search',
                {
                    params: { page, size: PAGE_SIZE, 'order.direction': 'DESC', 'order.property': 'alertTime' },
                    body: {},
                }
            )
            const items = response?.data ?? []
            alerts.push(...items.map(item => ({
                plantId: String(item?.plantId ?? ''),
                stationName: item?.stationName ?? undefined,
                deviceSn: item?.deviceSn ?? undefined,
                deviceType: item?.deviceType ?? undefined,
                code: item?.code != null ? String(item.code) : undefined,
                message: String(item?.showName ?? item?.addr ?? 'Alerta'),
                level: typeof item?.level === 'number' ? item.level : undefined,
                alertTime: item?.alertTime ? new Date(Number(item.alertTime) * 1000) : undefined,
            })))
            if (alerts.length >= (response?.total ?? 0) || items.length === 0) break
        }
        return alerts
    }

    // ------------------------------------------------------------------ histórico (backfill)

    supportsHistory(): boolean {
        return true
    }

    /** Geração por ano desde o início da usina (kWh). 1 chamada. */
    async getYearlyHistory(): Promise<Array<{ year: number, energyKwh: number }>> {
        const response = await this.request<{ records?: any[] }>('GET', `/maintain-s/history/power/${this.getProviderId()}/stats/total`)
        return (response?.records ?? [])
            .filter(r => r?.year)
            .map(r => ({ year: Number(r.year), energyKwh: this.toNumber(r.generationValue) }))
    }

    /** Geração por mês de um ano (kWh). 1 chamada. */
    async getMonthlyHistory(year: number): Promise<Array<{ year: number, month: number, energyKwh: number }>> {
        const response = await this.request<{ records?: any[] }>('GET', `/maintain-s/history/power/${this.getProviderId()}/stats/year`, { params: { year } })
        return (response?.records ?? [])
            .filter(r => r?.month)
            .map(r => ({ year, month: Number(r.month), energyKwh: this.toNumber(r.generationValue) }))
    }

    /** Geração por dia de um mês (kWh). 1 chamada. */
    async getDailyHistory(year: number, month: number): Promise<Array<{ year: number, month: number, day: number, energyKwh: number }>> {
        const response = await this.request<{ records?: any[] }>('GET', `/maintain-s/history/power/${this.getProviderId()}/stats/month`, { params: { year, month } })
        return (response?.records ?? [])
            .filter(r => r?.day)
            .map(r => ({ year, month, day: Number(r.day), energyKwh: this.toNumber(r.generationValue) }))
    }

    /** Dados cadastrais da usina (capacidade, endereço, coordenadas, status) a partir do snapshot. */
    async getStationInfo(): Promise<SolarmanStation> {
        return this.findStation()
    }

    // ------------------------------------------------------------------ snapshot

    private async findStation(): Promise<SolarmanStation> {
        const providerId = this.getProviderId()
        const station = (await this.getStationsSnapshot()).find(s => String(s.id) === providerId)
        if (!station) {
            throw new Error(`Usina ${this.brandLabel()} ${providerId} não encontrada na organização (inversor ${this.data?.id ?? 'desconhecido'})`)
        }
        return station
    }

    private async getStationsSnapshot({ force = false } = {}): Promise<SolarmanStation[]> {
        const key = this.cacheKey()
        const cached = snapshotCache.get(key)
        if (!force && cached && Date.now() - cached.fetchedAt < snapshotTtlMs()) {
            return cached.stations
        }

        const inflight = inflightSnapshots.get(key)
        if (inflight) return inflight

        const promise = this.fetchAllStations()
            .then(stations => {
                snapshotCache.set(key, { fetchedAt: Date.now(), stations })
                return stations
            })
            .finally(() => inflightSnapshots.delete(key))
        inflightSnapshots.set(key, promise)
        return promise
    }

    private async fetchAllStations(): Promise<SolarmanStation[]> {
        const all: SolarmanStation[] = []
        for (let page = 1; page <= 50; page++) {
            const response = await this.request<{ total?: number, data?: SolarmanStation[] }>(
                'POST',
                '/maintain-s/operating/station/search',
                {
                    params: { page, size: PAGE_SIZE, 'order.direction': 'DESC', 'order.property': 'id' },
                    body: {},
                }
            )
            const items = response?.data ?? []
            all.push(...items)
            if (all.length >= (response?.total ?? 0) || items.length === 0) break
        }
        return all
    }

    // ------------------------------------------------------------------ HTTP

    private async request<T>(
        method: 'GET' | 'POST',
        path: string,
        options: { params?: Record<string, unknown>, body?: unknown } = {},
        retried = false
    ): Promise<T> {
        const token = await this.ensureToken()
        const config: AxiosRequestConfig = {
            method,
            url: `${this.baseUrl()}${path}`,
            params: options.params,
            data: method === 'POST' ? (options.body ?? {}) : undefined,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`,
                'User-Agent': USER_AGENT,
                'Origin': this.baseUrl(),
            },
            timeout: 30_000,
        }

        try {
            const response = await this.throttled(() => this.withBackoff(() => axios(config)))
            return response.data as T
        } catch (error) {
            if (axios.isAxiosError(error) && error.response?.status === 401 && !retried) {
                tokenCache.delete(this.tokenKey())
                return this.request<T>(method, path, options, true)
            }
            throw this.wrapError(error, `${method} ${path}`)
        }
    }

    private async ensureToken(): Promise<string> {
        const key = this.tokenKey()
        const cached = tokenCache.get(key)
        if (cached && Date.now() < cached.expiresAt) return cached.token

        const { account, password } = this.getCredentials()
        let orgId = this.getCredentials().orgId

        if (!orgId) {
            // Descobre a organização: token pessoal → lista de organizações → primeira.
            const personal = await this.login(account, password)
            orgId = await this.discoverOrgId(personal.token)
        }

        const session = await this.login(account, password, orgId)
        const entry = { ...session, orgId }
        tokenCache.set(key, entry)
        return entry.token
    }

    private async login(account: string, password: string, orgId?: string): Promise<CachedToken> {
        const form = new URLSearchParams({
            ...this.loginFields(),
            identity_type: account.includes('@') ? '2' : '3',
            username: account,
            clear_text_pwd: password,
            password: createHash('sha256').update(password).digest('hex'),
            client_id: 'test',
        })
        if (orgId) form.set('org_id', orgId)

        try {
            const response = await this.throttled(() => this.withBackoff(() => axios.post(
                `${this.baseUrl()}/oauth-s/oauth/token`,
                form.toString(),
                { headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT }, timeout: 30_000 }
            )))
            const data = response.data ?? {}
            if (!data.access_token) {
                throw new Error(`${this.brandLabel()} login sem token: ${data.msg ?? data.error_description ?? data.error ?? JSON.stringify(data).slice(0, 200)}`)
            }
            const expiresIn = Number(data.expires_in) || 24 * 60 * 60
            // Renova com folga de 1 dia (token dura ~60 dias).
            return { token: data.access_token, expiresAt: Date.now() + Math.max(expiresIn - 86_400, 3_600) * 1000 }
        } catch (error) {
            throw this.wrapError(error, 'login')
        }
    }

    private async discoverOrgId(personalToken: string): Promise<string | undefined> {
        try {
            const response = await this.throttled(() => axios.get(`${this.baseUrl()}/user-s/acc/org/my`, {
                headers: { 'Authorization': `Bearer ${personalToken}`, 'User-Agent': USER_AGENT },
                timeout: 30_000,
            }))
            const orgs: any[] = Array.isArray(response.data) ? response.data : []
            const id = orgs[0]?.org?.id
            return id != null ? String(id) : undefined
        } catch (error) {
            throw this.wrapError(error, 'listar organizações')
        }
    }

    /** Fila serial global com intervalo aleatório de 1,5–3 s entre chamadas. */
    private throttled<R>(fn: () => Promise<R>): Promise<R> {
        const host = this.baseUrl()
        let state = hostQueues.get(host)
        if (!state) {
            state = { queue: Promise.resolve(), lastRequestAt: 0 }
            hostQueues.set(host, state)
        }
        const q = state
        const run = async () => {
            const minGap = Number(process.env.SOLARMAN_MIN_GAP_MS ?? 1500)
            const maxGap = Number(process.env.SOLARMAN_MAX_GAP_MS ?? 3000)
            const gap = minGap + Math.random() * Math.max(0, maxGap - minGap)
            const wait = q.lastRequestAt + gap - Date.now()
            if (wait > 0) await sleep(wait)
            try {
                return await fn()
            } finally {
                q.lastRequestAt = Date.now()
            }
        }
        const next = q.queue.then(run, run)
        q.queue = next.catch(() => undefined)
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
            const body = error.response?.data ? JSON.stringify(error.response.data).slice(0, 300) : error.message
            return new Error(`${this.brandLabel()} ${context} falhou (${status}): ${body}`)
        }
        return error instanceof Error ? error : new Error(String(error))
    }

    // ------------------------------------------------------------------ mapeamento

    private livePowerKw(station: SolarmanStation): number {
        if (!this.isFresh(station, LIVE_STALE_MS)) return 0
        return this.toNumber(station.generationPower) / 1000
    }

    private todayEnergyKwh(station: SolarmanStation): number {
        // Usina offline mantém o generationValue do último dia em que reportou: só vale se a
        // última leitura é de hoje (no fuso da usina).
        if (!station.lastUpdateTime) return 0
        const tz = station.regionTimezone || this.timezone()
        const day = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d)
        if (day(new Date(station.lastUpdateTime * 1000)) !== day(new Date())) return 0
        return this.toNumber(station.generationValue)
    }

    private isFresh(station: SolarmanStation, maxAgeMs: number): boolean {
        return !!station.lastUpdateTime && Date.now() - station.lastUpdateTime * 1000 <= maxAgeMs
    }

    private mapPlant(station: SolarmanStation): ProviderPlant {
        const latitude = this.toNumber(station.locationLat)
        const longitude = this.toNumber(station.locationLng)
        return {
            id: String(station.id),
            name: (station.name ?? 'Usina sem nome').trim(),
            capacityKw: this.toNumber(station.installedCapacity),
            totalEnergy: this.toNumber(station.generationTotal),
            status: this.mapStatus(station.networkStatus),
            location: latitude || longitude || station.locationAddress
                ? { latitude, longitude, address: station.locationAddress ?? undefined }
                : undefined,
            createdAt: station.createdDate ? new Date(station.createdDate * 1000) : undefined,
            updatedAt: station.lastUpdateTime ? new Date(station.lastUpdateTime * 1000) : undefined,
        }
    }

    private mapStatus(status?: string | null): ProviderPlantStatus {
        switch ((status ?? '').toUpperCase()) {
            case 'NORMAL': return 'ACTIVE'
            case 'PARTIAL_OFFLINE': return 'WARNING'
            case 'ALL_OFFLINE': return 'INACTIVE'
            case 'NO_DEVICE': return 'UNKNOWN'
            default: return 'UNKNOWN'
        }
    }

    // ------------------------------------------------------------------ config

    private getCredentials(): SolarmanCredentials {
        const prefix = this.envPrefix()
        const account = this.data?.providerApiKey || process.env[`${prefix}_ACCOUNT`]
        const password = this.data?.providerApiSecret || process.env[`${prefix}_PASSWORD`]
        if (!account || !password) {
            throw new Error(`Credenciais ${this.brandLabel()} não configuradas (inversor ou ${prefix}_ACCOUNT/${prefix}_PASSWORD)`)
        }
        const config = (this.data?.providerConfig ?? {}) as { orgId?: string | number }
        const orgId = config.orgId != null ? String(config.orgId) : (process.env[`${prefix}_ORG_ID`] || undefined)
        return { account, password, orgId }
    }

    private tokenKey(): string {
        const { account, orgId } = this.getCredentials()
        return `${this.baseUrl()}|${account}|${orgId ?? 'auto'}`
    }

    private cacheKey(): string {
        return this.tokenKey()
    }

    private baseUrl(): string {
        const url = this.data?.providerUrl || process.env[`${this.envPrefix()}_API_URL`] || this.defaultBaseUrl()
        return url.endsWith('/') ? url.slice(0, -1) : url
    }

    private timezone(): string {
        return this.data?.timezone || DEFAULT_TIMEZONE
    }

    private nowInTimezone(): { year: number, month: number } {
        const [year, month] = new Intl.DateTimeFormat('en-CA', { timeZone: this.timezone(), year: 'numeric', month: '2-digit' })
            .format(new Date()).split('-').map(Number)
        return { year, month }
    }

    private getProviderId(): string {
        const inverter = this.requireInverterData()
        if (!inverter.providerId) throw new Error('Inverter provider ID is not configured')
        return String(inverter.providerId).trim()
    }

    private toNumber(value: unknown): number {
        if (typeof value === 'number' && Number.isFinite(value)) return value
        if (typeof value === 'string') {
            const parsed = Number.parseFloat(value.replace(/,/g, '.'))
            if (Number.isFinite(parsed)) return parsed
        }
        return 0
    }
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
}
