import axios, { AxiosRequestConfig } from "axios"
import { createCipheriv, createHash } from "node:crypto"
import { InverterModel } from "../../models/inverter.model"
import { ProviderAlert, ProviderPlant, ProviderPlantStatus } from "../../models/provider-plant.model"
import { InverterApiRepository } from "../inverter-api.repository"

/**
 * Leapton (app "Leapton Home") — nuvem OEM Byte-Watt / BW Cloud (monitor.byte-watt.com).
 *
 * SOMENTE LEITURA. Portado de candreacchio/neovoltBattery_HomeAssistantPlugin (MIT) apenas o
 * que lê: login, lista de sistemas, potência ao vivo e estatísticas. Nenhum endpoint de escrita
 * (SOC mínimo, janelas de carga/descarga, configurações) existe aqui — não adicionar.
 *
 * Estratégia anti-bloqueio (igual Solarman):
 *  - Token por conta em memória do processo; renova só em 401 ou code 6069 (sessão expirada).
 *  - Lista de sistemas (status, kWp) em snapshot de 25 min compartilhado por todos os inversores.
 *  - Dados por sistema (potência + kWh do dia) em cache de 10 min: um ciclo de sync = 2 chamadas.
 *  - Fila serial com 1,5–3 s aleatórios entre chamadas e backoff exponencial em 403/429/5xx.
 *
 * providerId do inversor = sysSn do sistema na BW Cloud.
 * Credenciais: inversor (providerApiKey/Secret, providerUrl) ou LEAPTON_ACCOUNT / LEAPTON_PASSWORD / LEAPTON_API_URL.
 */

export type LeaptonSystem = {
    sysSn?: string
    systemId?: string | number
    sysName?: string | null
    remark?: string | null
    remarkI?: string | null // nome dado pelo instalador
    remarkSm?: string | null
    lastUploadtime?: string | null // "YYYY-MM-DD HH:mm:ss" UTC
    emsStatus?: string | null // Normal | Fault | Offline | Protection
    popv?: number | string | null // kWp FV
    poinv?: number | string | null // kW inversor
    minv?: string | null
}

type LeaptonEnvelope<T> = { code?: number, msg?: string, data?: T }
type CachedToken = { token: string, expiresAt: number }
type CachedSnapshot = { fetchedAt: number, systems: LeaptonSystem[] }
type CachedDetail = { fetchedAt: number, powerW: number, todayKwh: number, totalKwh: number }

const DEFAULT_LEAPTON_URL = 'https://monitor.byte-watt.com'
const DEFAULT_TIMEZONE = 'America/Fortaleza'
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const SESSION_EXPIRED = 6069
const SNAPSHOT_TTL_MS = 25 * 60 * 1000
const DETAIL_TTL_MS = 10 * 60 * 1000
const PAGE_SIZE = 50
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000

const tokenCache = new Map<string, CachedToken>()
const snapshotCache = new Map<string, CachedSnapshot>()
const inflightSnapshots = new Map<string, Promise<LeaptonSystem[]>>()
const detailCache = new Map<string, CachedDetail>()
let requestQueue: Promise<unknown> = Promise.resolve()
let lastRequestAt = 0

/** Só para testes. */
export function resetLeaptonStateForTests(): void {
    tokenCache.clear()
    snapshotCache.clear()
    inflightSnapshots.clear()
    detailCache.clear()
    requestQueue = Promise.resolve()
    lastRequestAt = 0
}

/** AES-256-CBC, chave = SHA-256(usuário), IV = MD5(usuário), PKCS#7, Base64 — protocolo do portal. */
export function encryptLeaptonPassword(password: string, username: string): string {
    const key = createHash('sha256').update(username, 'utf8').digest()
    const iv = createHash('md5').update(username, 'utf8').digest()
    const cipher = createCipheriv('aes-256-cbc', key, iv)
    return Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]).toString('base64')
}

export class LeaptonInverterApiRepository extends InverterApiRepository {
    constructor(data?: InverterModel) { super(data) }

    // ------------------------------------------------------------------ geração

    async getRealTimeGeneration(): Promise<{ power: number, energy: number }> {
        const detail = await this.getDetail()
        return { power: detail.powerW / 1000, energy: detail.todayKwh }
    }

    async getGenerationByDay(): Promise<number> {
        return (await this.getDetail()).todayKwh
    }

    /** Última leitura recebida pela nuvem (do snapshot da carteira). */
    override async getLastDataAt(): Promise<Date | null> {
        const sysSn = this.getProviderId()
        const system = (await this.getSystemsSnapshot()).find(s => String(s.sysSn) === sysSn)
        return system?.lastUploadtime ? new Date(`${system.lastUploadtime.replace(' ', 'T')}Z`) : null
    }

    async getGenerationByInterval(): Promise<number> {
        return (await this.getDetail()).powerW / 1000
    }

    async getGenerationByMonth(): Promise<number> {
        const { year, month, day } = this.today()
        return this.energyBetween(`${year}-${pad(month)}-01`, `${year}-${pad(month)}-${pad(day)}`)
    }

    async getGenerationByYear(): Promise<number> {
        const { year, month, day } = this.today()
        return this.energyBetween(`${year}-01-01`, `${year}-${pad(month)}-${pad(day)}`)
    }

    async listPlants(): Promise<ProviderPlant[]> {
        const systems = await this.getSystemsSnapshot({ force: true })
        return systems.filter(s => s.sysSn).map(s => ({
            id: String(s.sysSn),
            name: systemName(s),
            capacityKw: toNumber(s.popv) || undefined,
            status: mapStatus(s.emsStatus),
        }))
    }

    /**
     * "Alertas" a partir do status de cada sistema na lista (1 chamada, nunca sistema por sistema).
     * A BW Cloud não expõe um feed global de alarmes para conta de usuário.
     */
    async listActiveAlerts(): Promise<ProviderAlert[]> {
        const systems = await this.getSystemsSnapshot()
        return systems
            .filter(s => s.sysSn && ['fault', 'protection', 'offline'].includes((s.emsStatus ?? '').toLowerCase()))
            .map(s => ({
                plantId: String(s.sysSn),
                stationName: systemName(s),
                deviceSn: String(s.sysSn),
                code: String(s.emsStatus),
                message: (s.emsStatus ?? '').toLowerCase() === 'offline' ? 'Sistema offline' : `Status ${s.emsStatus}`,
            }))
    }

    // ------------------------------------------------------------------ dados por sistema

    private async getDetail(): Promise<CachedDetail> {
        const sysSn = this.getProviderId()
        const key = `${this.cacheKey()}|${sysSn}`
        const cached = detailCache.get(key)
        if (cached && Date.now() - cached.fetchedAt < DETAIL_TTL_MS) return cached

        const power = await this.request<Record<string, unknown>>(
            '/api/report/energyStorage/getLastPowerData',
            { sysSn, stationId: '' }
        )
        const { year, month, day } = this.today()
        const sum = await this.request<Record<string, unknown>>(
            '/api/stable/home/getSumDataForCustomer',
            { sn: sysSn, stationId: '', tday: `${year}-${pad(month)}-${pad(day)}` }
        )
        const detail: CachedDetail = {
            fetchedAt: Date.now(),
            powerW: Math.max(0, toNumber(power?.ppv)),
            todayKwh: toNumber(sum?.epvtoday),
            totalKwh: toNumber(sum?.epvtotal),
        }
        detailCache.set(key, detail)
        return detail
    }

    // ------------------------------------------------------------------ histórico (backfill)
    // Só há energia por intervalo (getEnergyStatistics → epvT): 1 chamada por mês / por dia.
    // Sem total por ano: o backfill parte da data de ativação. Nunca consulta datas futuras.

    supportsHistory(): boolean {
        return true
    }

    async getMonthlyHistory(year: number): Promise<Array<{ month: number, energyKwh: number }>> {
        const today = this.today()
        const out: Array<{ month: number, energyKwh: number }> = []
        for (let month = 1; month <= 12; month++) {
            if (year > today.year || (year === today.year && month > today.month)) break
            const lastDay = year === today.year && month === today.month ? today.day : daysInMonth(year, month)
            const energyKwh = await this.energyBetween(`${year}-${pad(month)}-01`, `${year}-${pad(month)}-${pad(lastDay)}`)
            out.push({ month, energyKwh })
        }
        return out
    }

    async getDailyHistory(year: number, month: number): Promise<Array<{ day: number, energyKwh: number }>> {
        const today = this.today()
        if (year > today.year || (year === today.year && month > today.month)) return []
        const lastDay = year === today.year && month === today.month ? today.day : daysInMonth(year, month)
        const out: Array<{ day: number, energyKwh: number }> = []
        for (let day = 1; day <= lastDay; day++) {
            const date = `${year}-${pad(month)}-${pad(day)}`
            out.push({ day, energyKwh: await this.energyBetween(date, date) })
        }
        return out
    }

    private async energyBetween(beginDate: string, endDate: string): Promise<number> {
        const stats = await this.request<Record<string, unknown>>(
            '/api/report/energy/getEnergyStatistics',
            { sysSn: this.getProviderId(), stationId: '', beginDate, endDate }
        )
        return toNumber(stats?.epvT)
    }

    private async getSystemsSnapshot({ force = false } = {}): Promise<LeaptonSystem[]> {
        const key = this.cacheKey()
        const cached = snapshotCache.get(key)
        if (!force && cached && Date.now() - cached.fetchedAt < SNAPSHOT_TTL_MS) return cached.systems

        const inflight = inflightSnapshots.get(key)
        if (inflight) return inflight

        const promise = this.fetchAllSystems()
            .then(systems => {
                snapshotCache.set(key, { fetchedAt: Date.now(), systems })
                return systems
            })
            .finally(() => inflightSnapshots.delete(key))
        inflightSnapshots.set(key, promise)
        return promise
    }

    /**
     * Conta de instalador: lista paginada da carteira (essSystemData/getSystemPage, traz kWp,
     * status e última leitura). Conta de usuário final: cai na lista do menu (getCustomMenuEssList).
     */
    private async fetchAllSystems(): Promise<LeaptonSystem[]> {
        const all: LeaptonSystem[] = []
        for (let pageIndex = 1; pageIndex <= 20; pageIndex++) {
            const page = await this.request<{ total?: number, rows?: LeaptonSystem[] }>(
                '/api/stable/essSystemData/getSystemPage', { pageIndex, pageSize: PAGE_SIZE }
            )
            const rows = (page?.rows ?? []).filter(s => s && typeof s === 'object')
            all.push(...rows)
            if (rows.length === 0 || all.length >= (page?.total ?? 0)) break
        }
        if (all.length > 0) return all
        const menu = await this.request<LeaptonSystem[]>('/api/stable/home/getCustomMenuEssList', { inverterMode: 0 })
        return Array.isArray(menu) ? menu.filter(s => s && typeof s === 'object') : []
    }

    // ------------------------------------------------------------------ HTTP (somente GET)

    private async request<T>(path: string, params: Record<string, unknown>, retried = false): Promise<T> {
        const token = await this.ensureToken()
        const config: AxiosRequestConfig = {
            method: 'GET',
            url: `${this.baseUrl()}${path}`,
            params,
            headers: {
                'Accept': 'application/json, text/plain, */*',
                'Authorization': `Bearer ${token}`,
                'User-Agent': USER_AGENT,
                'language': 'en-US',
                'platform': 'AK9D8H',
                'System': 'alphacloud',
                'operationDate': new Date().toISOString().slice(0, 19).replace('T', ' '),
            },
            timeout: 30_000,
        }

        let body: LeaptonEnvelope<T>
        try {
            body = (await this.throttled(() => this.withBackoff(() => axios(config)))).data ?? {}
        } catch (error) {
            if (axios.isAxiosError(error) && error.response?.status === 401 && !retried) {
                tokenCache.delete(this.cacheKey())
                return this.request<T>(path, params, true)
            }
            throw this.wrapError(error, `GET ${path}`)
        }

        if (body.code === SESSION_EXPIRED && !retried) {
            tokenCache.delete(this.cacheKey())
            return this.request<T>(path, params, true)
        }
        if (body.code !== 200 && body.code !== 0) {
            throw new Error(`Leapton GET ${path} falhou (code ${body.code}): ${body.msg ?? ''}`)
        }
        return body.data as T
    }

    private async ensureToken(): Promise<string> {
        const key = this.cacheKey()
        const cached = tokenCache.get(key)
        if (cached && Date.now() < cached.expiresAt) return cached.token

        const { account, password } = this.getCredentials()
        try {
            const response = await this.throttled(() => this.withBackoff(() => axios.post(
                `${this.baseUrl()}/api/usercenter/cloud/user/login`,
                { username: account, password: encryptLeaptonPassword(password, account) },
                { headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT }, timeout: 30_000 }
            )))
            const data = response.data ?? {}
            const token = data.token ?? data.data?.token
            if ((data.code !== 200 && data.code !== 0) || !token) {
                throw new Error(`Leapton login recusado (code ${data.code}): ${data.msg ?? ''}`)
            }
            tokenCache.set(key, { token, expiresAt: Date.now() + TOKEN_TTL_MS })
            return token
        } catch (error) {
            throw this.wrapError(error, 'login')
        }
    }

    private throttled<R>(fn: () => Promise<R>): Promise<R> {
        const run = async () => {
            const minGap = Number(process.env.LEAPTON_MIN_GAP_MS ?? 1500)
            const maxGap = Number(process.env.LEAPTON_MAX_GAP_MS ?? 3000)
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
            const body = error.response?.data ? JSON.stringify(error.response.data).slice(0, 300) : error.message
            return new Error(`Leapton ${context} falhou (${status}): ${body}`)
        }
        return error instanceof Error ? error : new Error(String(error))
    }

    // ------------------------------------------------------------------ config

    private getCredentials(): { account: string, password: string } {
        const account = this.data?.providerApiKey || process.env.LEAPTON_ACCOUNT
        const password = this.data?.providerApiSecret || process.env.LEAPTON_PASSWORD
        if (!account || !password) {
            throw new Error('Credenciais Leapton não configuradas (inversor ou LEAPTON_ACCOUNT/LEAPTON_PASSWORD)')
        }
        return { account, password }
    }

    private cacheKey(): string {
        return `${this.baseUrl()}|${this.getCredentials().account}`
    }

    private baseUrl(): string {
        const url = this.data?.providerUrl || process.env.LEAPTON_API_URL || DEFAULT_LEAPTON_URL
        return url.endsWith('/') ? url.slice(0, -1) : url
    }

    private today(): { year: number, month: number, day: number } {
        const [year, month, day] = new Intl.DateTimeFormat('en-CA', { timeZone: this.data?.timezone || DEFAULT_TIMEZONE })
            .format(new Date()).split('-').map(Number)
        return { year, month, day }
    }

    private getProviderId(): string {
        const inverter = this.requireInverterData()
        if (!inverter.providerId) throw new Error('Inverter provider ID (sysSn) is not configured')
        return String(inverter.providerId).trim()
    }
}

function systemName(s: LeaptonSystem): string {
    const name = [s.remarkI, s.sysName, s.remark, s.remarkSm].find(v => typeof v === 'string' && v.trim())
    return (name ?? `Leapton ${String(s.sysSn ?? '').slice(-4)}`).trim()
}

function mapStatus(status?: string | null): ProviderPlantStatus {
    switch ((status ?? '').toLowerCase()) {
        case 'normal': return 'ACTIVE'
        case 'fault':
        case 'protection': return 'ERROR'
        case 'offline': return 'INACTIVE'
        default: return 'UNKNOWN'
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

function pad(n: number): string {
    return String(n).padStart(2, '0')
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
}

function daysInMonth(year: number, month: number): number {
    return new Date(Date.UTC(year, month, 0)).getUTCDate()
}
