import { z } from 'zod'

/** Payload do Solo Pro → Solo App (Sprint 9). Espelhado em solo-pro/artifacts/api-server/src/lib/soloapp-client.ts. */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data no formato YYYY-MM-DD')

export const ProImportPayloadSchema = z.object({
    source: z.object({ proClientId: z.number().int(), proPlantId: z.number().int() }),
    client: z.object({
        name: z.string().trim().min(1),
        cpfCnpj: z.string()
            .transform(v => v.replace(/\D/g, ''))
            .refine(v => v.length === 11 || v.length === 14, 'CPF/CNPJ precisa ter 11 ou 14 dígitos'),
        email: z.string().trim().toLowerCase().pipe(z.string().email()),
        phone: z.string().optional(),
        address: z.string().optional(),
        soloappId: z.string().optional(),
    }),
    plant: z.object({
        name: z.string().trim().min(1),
        installedPowerKw: z.number().optional(),
        address: z.string().optional(),
        city: z.string().optional(),
        state: z.string().optional(),
        activatedAt: isoDate.optional(),
    }),
    inverters: z.array(z.object({
        provider: z.string().trim().toLowerCase(),
        providerId: z.string().trim().min(1),
        providerPlantId: z.string().optional(),
        providerPlantName: z.string().optional(),
        serialNumber: z.string().optional(),
        manufacturer: z.string().optional(),
        nominalPowerKw: z.number().optional(),
    })).min(1),
    consumerUnit: z.object({
        installationNumber: z.string().trim().min(1),
        clientNumber: z.string().optional(),
        accountHolder: z.string().optional(),
        distributor: z.string().default('Enel CE'),
    }).optional(),
    enel: z.object({
        login: z.string().min(1),
        password: z.string().min(1),
        source: z.enum(['pessoa', 'empresa']).default('pessoa'),
    }).optional(),
})

export type ProImportPayload = z.infer<typeof ProImportPayloadSchema>

export type ImportResult = {
    clientId: string
    clientCreated: boolean
    plantId: string
    inverterIds: string[]
    consumerUnitId: string | null
    faturapi: 'connected' | 'credentials_updated' | 'already_connected' | 'skipped' | 'error'
    faturapiError?: string
    backfill: Record<string, 'queued' | 'unsupported'>
}
