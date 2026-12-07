import { useEffect, useState } from 'react'
import { useAuthenticatedApi } from '@/frontend/auth/hooks/useAuthenticatedApi'

export interface EnergyStatusData {
    selfConsumptionShare: number | null
    shareReference: string | null
    offline: Array<{ inverterId: string; name: string | null; lastDataAt: string }>
    totalInverters: number
}

/** Autoconsumo do último ciclo e inversores sem comunicação (para a cena do painel). */
export function useEnergyStatus(inverterIds?: string[]) {
    const api = useAuthenticatedApi()
    const [data, setData] = useState<EnergyStatusData | null>(null)
    const key = (inverterIds ?? []).join(',')

    useEffect(() => {
        if (!api.isAuthenticated) return
        let cancelled = false
        api.get(`/client/energy-status${key ? `?inverterIds=${encodeURIComponent(key)}` : ''}`)
            .then((res) => { if (!cancelled && res.data?.success) setData(res.data.data) })
            .catch(() => { /* opcional: a cena funciona sem */ })
        return () => { cancelled = true }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [api.isAuthenticated, key])

    // Todos os inversores do filtro sem comunicar: a cena mostra "sem comunicação desde".
    const allOffline = !!data && data.totalInverters > 0 && data.offline.length === data.totalInverters
    const offlineSince = allOffline
        ? data!.offline.map((o) => o.lastDataAt).sort().at(-1) ?? null
        : null

    return { selfConsumptionShare: data?.selfConsumptionShare ?? null, offlineSince }
}
