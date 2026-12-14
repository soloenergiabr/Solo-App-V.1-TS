import { randomUUID } from "node:crypto"
import axios, { AxiosRequestConfig } from "axios"
import { InverterModel } from "../../models/inverter.model"
import { ProviderPlant, ProviderPlantStatus } from "../../models/provider-plant.model"
import { InverterApiRepository } from "../inverter-api.repository"

type SolplanetLoginResponse = {
    result?: {
        token?: string
    }
}

type SolplanetPlantListResponse = {
    result?: Array<any>
}

type SolplanetPlantDetailResponse = {
    result?: {
        etoday: number, // in kWh
        etotal: number // in MWh
        totalPower: number // in kW
    }
}

type SolplanetProductionResponse = {
    result?: {
        data?: {
            ac?: Array<string | number>
        }
        x?: Array<string>
    }
}

type SolplanetYearResponse = {
    result?: Array<{ energy?: number | string, value?: number | string }>
}

type SolplanetRequestOptions = {
    method?: 'GET' | 'POST'
    params?: Record<string, string | number | boolean | undefined>
    body?: Record<string, unknown>
    authenticated?: boolean
}

const DEFAULT_SOLPLANET_URL = 'https://internation-pro-cloud.solplanet.net/api'
const INTERVAL_HOURS = 10 / 60 // 10-minute intervals in hours

export class SolplanetProInverterApiRepository extends InverterApiRepository {
    private sessionToken?: string
    private sessionCookie?: string
    private tokenExpiresAt?: number
    private sessionAccountKey?: string

    constructor(data?: InverterModel) { super(data) }

    override setInverterData(data: InverterModel): void {
        super.setInverterData(data)
        this.resetSession()
    }

    async getRealTimeGeneration(): Promise<{ power: number, energy: number }> {
        // plantDetail.totalPower is the installed capacity, not live output. The plant list
        // carries the live values (pacnow, etoday, emonth) with their units.
        const record = await this.findPlantListRecord()
        if (record) {
            return {
                power: this.toKw(record.pacnow, record.pacnow_u),
                energy: this.toKwh(record.etoday, record.etoday_u),
            }
        }

        const plantId = this.getProviderId()
        const detailResponse = await this.requestSolplanet<SolplanetPlantDetailResponse>('/plant/plantDetail', {
            method: 'GET',
            params: { plantId }
        })
        if (!detailResponse?.result) {
            throw new Error(
                `Solplanet API returned no result for plant ${plantId} (inverter ${this.data?.id ?? 'unknown'})`
            )
        }
        const detail = detailResponse.result as any
        return { power: 0, energy: this.toKwh(detail.etoday, detail.etoday_u) }
    }

    private async findPlantListRecord(): Promise<any | null> {
        const plantId = String(this.getProviderId())
        let currentPage = 1
        let totalPages = 1
        do {
            const response = await this.requestSolplanet<SolplanetPlantListResponse>('/overview/getPlantList', {
                method: 'GET',
                params: { current: currentPage, pageSize: 10, country: '', startDate: '', endDate: '', timeType: 1, devType: 3, version: 1 }
            })
            const result = response?.result as any
            const hit = (result?.records ?? []).find((r: any) => String(r?.stationid ?? r?.plantId ?? r?.id) === plantId)
            if (hit) return hit
            totalPages = result?.totalPageNum ?? 1
            currentPage++
        } while (currentPage <= totalPages)
        return null
    }

    private toKw(value: unknown, unit?: string): number {
        const n = this.toNumber(value as any)
        const u = (unit ?? 'W').toUpperCase()
        return u === 'KW' ? n : u === 'MW' ? n * 1000 : n / 1000
    }

    private toKwh(value: unknown, unit?: string): number {
        const n = this.toNumber(value as any)
        const u = (unit ?? 'kWh').toUpperCase()
        return u === 'MWH' ? n * 1000 : u === 'GWH' ? n * 1_000_000 : u === 'WH' ? n / 1000 : n
    }

    async getGenerationByDay(): Promise<number> {
        const intervals = await this.fetchDailyProduction()
        return intervals.reduce((acc, value) => acc + (value * INTERVAL_HOURS), 0)
    }

    async getGenerationByMonth(): Promise<number> {
        const record = await this.findPlantListRecord()
        if (record && record.emonth !== undefined) return this.toKwh(record.emonth, record.emonth_u)
        const plantId = this.getProviderId()
        const response = await this.requestSolplanet<SolplanetProductionResponse>('/chart/production/international/month', {
            method: 'GET',
            params: {
                plantId,
                isno: '',
                date: this.formatMonth(new Date())
            }
        })

        const series = response?.result?.data?.ac ?? []
        const values = series.map(value => this.toNumber(value))
        return values.reduce((acc, value) => acc + value, 0)
    }

    async getGenerationByYear(): Promise<number> {
        const plantId = this.getProviderId()
        const year = this.formatYear(new Date())
        const response = await this.requestSolplanet<SolplanetYearResponse>(`/plant/${plantId}/year/${year}`, {
            method: 'GET'
        })

        const series = response?.result ?? []
        return series.reduce((acc, entry) => acc + this.toNumber(entry?.energy ?? entry?.value), 0)
    }

    async getGenerationByInterval(): Promise<number> {
        const intervals = await this.fetchDailyProduction()
        if (!intervals.length) {
            return 0
        }

        return intervals[intervals.length - 1]
    }

    async listPlants(): Promise<ProviderPlant[]> {
        const allRecords: any[] = []
        let currentPage = 1
        let totalPages = 1

        do {
            const response = await this.requestSolplanet<SolplanetPlantListResponse>('/overview/getPlantList', {
                method: 'GET',
                params: {
                    current: currentPage,
                    pageSize: 10,
                    country: '',
                    startDate: '',
                    endDate: '',
                    timeType: 1,
                    devType: 3,
                    version: 1
                }
            })

            const result = response?.result as any
            if (result?.records) {
                allRecords.push(...result.records)
            }

            totalPages = result?.totalPageNum ?? 1
            currentPage++

        } while (currentPage <= totalPages)

        return allRecords.map(record => this.mapPlantRecord(record))
    }

    // ------------------------------------------------------------------ histórico (backfill)
    // Endpoints do portal Pro (bundle web, p__plant-center…plant-detail): /api/plant/production/international/*
    // Resposta: { result: { x: [rótulos], unit: 'kWh'|'MWh', data: { ac: [valores] } } }

    supportsHistory(): boolean {
        return true
    }

    async getYearlyHistory(): Promise<Array<{ year: number, energyKwh: number }>> {
        const series = await this.fetchProductionSeries('total', {})
        return series.map(({ label, energyKwh }) => ({ year: Number(label), energyKwh }))
    }

    async getMonthlyHistory(year: number): Promise<Array<{ month: number, energyKwh: number }>> {
        const series = await this.fetchProductionSeries('year', { date: String(year) })
        return series.map(({ label, energyKwh }) => ({ month: Number(label), energyKwh }))
    }

    async getDailyHistory(year: number, month: number): Promise<Array<{ day: number, energyKwh: number }>> {
        const series = await this.fetchProductionSeries('month', { date: `${year}-${String(month).padStart(2, '0')}` })
        return series.map(({ label, energyKwh }) => ({ day: Number(label), energyKwh }))
    }

    private async fetchProductionSeries(kind: 'total' | 'year' | 'month', params: Record<string, string>) {
        const response = await this.requestSolplanet<{ result?: { x?: string[], unit?: string, data?: { ac?: unknown[] } } }>(
            `/plant/production/international/${kind}`,
            { method: 'GET', params: { plantId: this.getProviderId(), isno: '', ...params } }
        )
        const labels = response?.result?.x ?? []
        const values = response?.result?.data?.ac ?? []
        const unit = response?.result?.unit
        return labels.map((label, i) => ({ label, energyKwh: this.round(this.toKwh(values[i], unit)) }))
    }

    private round(n: number): number {
        return Math.round(n * 1000) / 1000
    }

    private async fetchDailyProduction(date = new Date()): Promise<number[]> {
        const plantId = this.getProviderId()
        const response = await this.requestSolplanet<SolplanetProductionResponse>('/chart/production/international/daily', {
            method: 'GET',
            params: {
                plantId,
                isno: '',
                date: this.formatDate(date)
            }
        })

        const series = response?.result?.data?.ac ?? []
        return series.map(value => this.toNumber(value))
    }

    private getProviderId(): string {
        const inverter = this.requireInverterData()
        if (!inverter.providerId) {
            throw new Error('Inverter provider ID is not configured')
        }
        return inverter.providerId
    }

    private async requestSolplanet<T>(path: string, options: SolplanetRequestOptions = {}): Promise<T> {
        const baseUrl = this.resolveProviderUrl()
        const normalizedBase = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl
        const normalizedPath = path.startsWith('/') ? path : `/${path}`
        const url = `${normalizedBase}${normalizedPath}`

        const headers: Record<string, string> = options.method === 'GET' ? {} : { 'Content-Type': 'application/json' }

        if (options.authenticated !== false) {
            const { token, cookie } = await this.ensureSession()
            headers['Token'] = token
            headers['Authorization'] = `Bearer ${token}`
            if (cookie) {
                headers['Cookie'] = cookie
            }
        }

        // Clean up params - remove undefined/null/empty values
        const cleanParams: Record<string, string | number | boolean> = {}
        if (options.params) {
            Object.entries(options.params).forEach(([key, value]) => {
                if (value !== undefined && value !== null && value !== '') {
                    cleanParams[key] = value
                }
            })
        }

        const axiosConfig: AxiosRequestConfig = {
            method: options.method ?? 'GET',
            url,
            headers,
            params: Object.keys(cleanParams).length > 0 ? cleanParams : undefined,
            data: options.method && options.method !== 'GET' && options.body ? options.body : undefined
        }

        try {
            const response = await axios(axiosConfig)
            return response.data
        } catch (error) {
            if (axios.isAxiosError(error)) {
                const status = error.response?.status ?? 'unknown'
                const errorBody = error.response?.data ? JSON.stringify(error.response.data) : error.message
                throw new Error(`Solplanet API request failed (${status}): ${errorBody}`)
            }
            throw error
        }
    }

    private async ensureSession(): Promise<{ token: string, cookie?: string }> {
        const { account, password } = this.getAuthCredentials()
        const signature = `${account}:${password}`
        const isValid = this.sessionToken && this.tokenExpiresAt && Date.now() < this.tokenExpiresAt && this.sessionAccountKey === signature

        if (isValid && this.sessionToken) {
            return {
                token: this.sessionToken,
                cookie: this.sessionCookie
            }
        }


        // O login da Solplanet falha de forma intermitente (504 / resposta sem token):
        // uma segunda tentativa após alguns segundos resolve na maioria das vezes.
        let loginResponse
        try {
            loginResponse = await this.login(account, password)
        } catch (error) {
            await new Promise(resolve => setTimeout(resolve, 3000))
            loginResponse = await this.login(account, password)
        }
        if (!(loginResponse.data?.result?.token ?? (loginResponse.data as any)?.token)) {
            await new Promise(resolve => setTimeout(resolve, 3000))
            loginResponse = await this.login(account, password)
        }
        const loginData = loginResponse.data

        const token = loginData?.result?.token ?? (loginData as any)?.token
        const apiKey = (loginData as any)?.data?.apitoken ?? (loginData as any)?.apitoken
        const expireSeconds = (loginData as any)?.data?.expire ?? (loginData as any)?.expire

        if (!token) {
            throw new Error(`Solplanet login failed for inverter ${this.data?.id ?? 'unknown'}: missing token`)
        }

        let acwTc = ''
        const setCookie = loginResponse.headers['set-cookie']
        if (setCookie) {
            const cookies = Array.isArray(setCookie) ? setCookie : [setCookie]
            const acwCookie = cookies.find((c: string) => c.trim().startsWith('acw_tc='))
            if (acwCookie) {
                acwTc = acwCookie.split(';')[0]
            }
        }

        this.sessionToken = token
        this.sessionCookie = this.buildCookie(apiKey, acwTc)
        this.tokenExpiresAt = expireSeconds ? Date.now() + expireSeconds * 1000 : Date.now() + (15 * 60 * 1000)
        this.sessionAccountKey = signature

        return {
            token: this.sessionToken || "",
            cookie: this.sessionCookie
        }
    }

    private async login(account: string, password: string): Promise<{ data: SolplanetLoginResponse, headers: any }> {
        const baseUrl = this.resolveProviderUrl()
        const normalizedBase = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl
        const url = `${normalizedBase}/user/login`

        try {
            const response = await axios.post(url, {
                account,
                pwd: password,
                type: "account"
            }, {
                headers: { 'Content-Type': 'application/json' }
            })
            return { data: response.data, headers: response.headers }
        } catch (error) {
            if (axios.isAxiosError(error)) {
                const status = error.response?.status ?? 'unknown'
                const errorBody = error.response?.data ? JSON.stringify(error.response.data) : error.message
                throw new Error(`Solplanet login failed (${status}): ${errorBody}`)
            }
            throw error
        }
    }

    private buildCookie(apiToken: string | undefined, acwTc: string): string | undefined {
        const cookieParts: string[] = []

        if (acwTc) {
            cookieParts.push(acwTc)
        }

        if (apiToken) {
            cookieParts.push(`apitoken=${apiToken}`)
        }

        return cookieParts.length > 0 ? cookieParts.join('; ') : undefined
    }

    private getAuthCredentials(): { account: string, password: string } {
        const account = this.data?.providerApiKey ?? process.env.SOLPLANET_ADMIN_ACCOUNT
        const password = this.data?.providerApiSecret ?? process.env.SOLPLANET_ADMIN_PASSWORD

        if (!account || !password) {
            throw new Error('Solplanet account credentials not configured')
        }

        return { account, password }
    }

    private resolveProviderUrl(): string {
        return this.data?.providerUrl ?? process.env.SOLPLANET_ADMIN_API_URL ?? DEFAULT_SOLPLANET_URL
    }

    private formatDate(date: Date): string {
        const year = date.getFullYear()
        const month = String(date.getMonth() + 1).padStart(2, '0')
        const day = String(date.getDate()).padStart(2, '0')
        return `${year}-${month}-${day}`
    }

    private formatMonth(date: Date): string {
        const year = date.getFullYear()
        const month = String(date.getMonth() + 1).padStart(2, '0')
        return `${year}-${month}`
    }

    private formatYear(date: Date): string {
        return `${date.getFullYear()}`
    }

    private mapPlantRecord(record: any): ProviderPlant {
        return {
            id: record?.stationid ? String(record.stationid) : randomUUID(),
            name: record?.stationname ?? record?.name ?? 'Unknown Plant',
            capacityKw: this.toNumber(record?.totalpower ?? record?.capacity),
            totalEnergy: this.toNumber(record?.etotal ?? record?.totalEnergy),
            status: this.mapPlantStatus(record?.status),
            location: this.buildLocation(record),
            createdAt: record?.createdt ? new Date(record.createdt) : undefined,
            updatedAt: record?.ludt ? new Date(typeof record.ludt === 'string' ? record.ludt.replace(' ', 'T') : record.ludt) : undefined
        }
    }

    private buildLocation(record: any) {
        if (!record) return undefined

        const latitude = this.toNumber(record.latitude ?? record.wd)
        const longitude = this.toNumber(record.longitude ?? record.jd)

        if (!latitude && !longitude && !record.country && !record.city && !record.address) {
            return undefined
        }

        return {
            latitude,
            longitude,
            country: record.countryStr ?? (record.country ? String(record.country) : undefined),
            state: record.provinceStr ?? record.state ?? (record.province ? String(record.province) : undefined),
            city: record.city,
            address: record.street ?? record.address
        }
    }

    private mapPlantStatus(status: unknown): ProviderPlantStatus {
        if (typeof status === 'number') {
            switch (status) {
                case 1:
                    return 'ACTIVE'
                case 0:
                    return 'INACTIVE'
                case 2:
                    return 'WARNING'
                case 3:
                    return 'ERROR'
                default:
                    return 'UNKNOWN'
            }
        }

        if (typeof status === 'string') {
            switch (status.toLowerCase()) {
                case 'active':
                case 'online':
                    return 'ACTIVE'
                case 'inactive':
                case 'offline':
                    return 'INACTIVE'
                case 'warning':
                    return 'WARNING'
                case 'error':
                case 'fault':
                    return 'ERROR'
                default:
                    return 'UNKNOWN'
            }
        }

        return 'UNKNOWN'
    }

    private toNumber(value: unknown): number {
        if (typeof value === 'number' && Number.isFinite(value)) {
            return value
        }

        if (typeof value === 'string') {
            const parsed = Number.parseFloat(value.replace(/,/g, '.'))
            if (Number.isFinite(parsed)) {
                return parsed
            }
        }

        return 0
    }

    private resetSession(): void {
        this.sessionToken = undefined
        this.sessionCookie = undefined
        this.tokenExpiresAt = undefined
        this.sessionAccountKey = undefined
    }
}
