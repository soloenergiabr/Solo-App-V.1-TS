import { Prisma, type PrismaClient } from '@/app/generated/prisma';

/**
 * Balanço energético de um ciclo de leitura da fatura.
 *
 *  geração (G)        = energia do inversor somada nos dias do ciclo (data de leitura anterior
 *                       até a atual, igual à medição da distribuidora)
 *  injetada (I)       = da fatura quando vem; senão estimada pelos créditos da usina:
 *                       Σ compensado nas UCs da usina + variação do saldo de créditos
 *  autoconsumo (S)    = G − I (o que a casa usou direto do telhado, sem passar pelo medidor)
 *  consumo real       = consumo da rede (fatura) + S
 *  economia real (R$) = compensação na fatura + S × tarifa efetiva
 *                       (tarifa efetiva = R$ compensado ÷ kWh compensado: já com impostos)
 *
 * Só faz sentido na UC geradora (onde o sistema está instalado). Nas demais UCs a economia
 * real é a própria compensação dos créditos.
 */

export const LOCAL_TZ = 'America/Fortaleza';
export const MIN_COVERAGE = 0.8;
/** Injetada acima de geração × fator = ciclos desalinhados ou geração sub-medida: não calcula autoconsumo. */
export const MAX_INJECTED_OVER_GENERATION = 1.05;

export type InjectedMethod = 'bill' | 'credits' | 'compensated_only';

export interface BalanceInput {
    billingDays: number;
    /** Energia gerada por dia local (YYYY-MM-DD → kWh), já só com os dias do ciclo. */
    dailyGenerationKwh: Map<string, number>;
    gridConsumptionKwh: number | null;
    injectedFromBillKwh: number | null;
    /** Σ compensado no mês nas UCs da usina. */
    plantCompensatedKwh: number | null;
    /** Σ (saldo atual − saldo anterior) nas UCs da usina; null se faltar histórico. */
    plantCreditDeltaKwh: number | null;
    compensationValue: number | null; // R$ abatidos pela GD nesta fatura
    compensatedKwh: number | null; // kWh compensados nesta fatura
    tariffTe: number | null;
    tariffTusd: number | null;
}

export interface EnergyBalance {
    status: 'ok' | 'insufficient_generation_data' | 'missing_reading_period' | 'inconsistent_injection';
    generationKwh: number | null;
    coverageDays: number;
    billingDays: number;
    injectedKwh: number | null;
    injectedMethod: InjectedMethod | null;
    selfConsumptionKwh: number | null;
    realConsumptionKwh: number | null;
    effectiveTariff: number | null;
    tariffMethod: 'compensation' | 'te_tusd' | null;
    selfConsumptionValue: number | null;
    compensationValue: number;
    realSavings: number;
}

const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

export function computeBalance(input: BalanceInput): EnergyBalance {
    const compensationValue = Math.max(0, input.compensationValue ?? 0);
    const coverageDays = input.dailyGenerationKwh.size;
    const base: EnergyBalance = {
        status: 'ok',
        generationKwh: null,
        coverageDays,
        billingDays: input.billingDays,
        injectedKwh: null,
        injectedMethod: null,
        selfConsumptionKwh: null,
        realConsumptionKwh: null,
        effectiveTariff: null,
        tariffMethod: null,
        selfConsumptionValue: null,
        compensationValue: round(compensationValue),
        realSavings: round(compensationValue),
    };

    if (input.billingDays <= 0 || coverageDays / input.billingDays < MIN_COVERAGE) {
        return { ...base, status: 'insufficient_generation_data' };
    }

    // Dias sem leitura do inversor recebem a média dos dias medidos (cobertura ≥ 80%).
    const measured = [...input.dailyGenerationKwh.values()].reduce((sum, kwh) => sum + kwh, 0);
    const generationKwh = measured * (input.billingDays / coverageDays);

    let injectedKwh: number | null = null;
    let injectedMethod: InjectedMethod | null = null;
    if (input.injectedFromBillKwh != null) {
        injectedKwh = input.injectedFromBillKwh;
        injectedMethod = 'bill';
    } else if (input.plantCompensatedKwh != null && input.plantCreditDeltaKwh != null) {
        injectedKwh = input.plantCompensatedKwh + input.plantCreditDeltaKwh;
        injectedMethod = 'credits';
    } else if (input.plantCompensatedKwh != null) {
        injectedKwh = input.plantCompensatedKwh;
        injectedMethod = 'compensated_only';
    }

    const tariffFromCompensation = input.compensatedKwh && input.compensatedKwh > 0 && compensationValue > 0
        ? compensationValue / input.compensatedKwh
        : null;
    const teTusd = (input.tariffTe ?? 0) + (input.tariffTusd ?? 0);
    const effectiveTariff = tariffFromCompensation ?? (teTusd > 0 ? teTusd : null);
    const tariffMethod = tariffFromCompensation != null ? 'compensation' : effectiveTariff != null ? 'te_tusd' : null;

    // Injetar mais do que gerou é inconsistência de dados (ciclos desalinhados, geração sub-medida):
    // mostra geração e injeção, mas não inventa autoconsumo zero.
    if (injectedKwh != null && injectedKwh > generationKwh * MAX_INJECTED_OVER_GENERATION) {
        return {
            ...base,
            status: 'inconsistent_injection',
            generationKwh: round(generationKwh, 1),
            injectedKwh: round(injectedKwh, 1),
            injectedMethod,
        };
    }
    const selfConsumptionKwh = injectedKwh != null ? Math.max(0, generationKwh - Math.max(0, injectedKwh)) : null;
    const selfConsumptionValue = selfConsumptionKwh != null && effectiveTariff != null ? selfConsumptionKwh * effectiveTariff : null;

    return {
        ...base,
        generationKwh: round(generationKwh, 1),
        injectedKwh: injectedKwh != null ? round(Math.max(0, injectedKwh), 1) : null,
        injectedMethod,
        selfConsumptionKwh: selfConsumptionKwh != null ? round(selfConsumptionKwh, 1) : null,
        realConsumptionKwh: selfConsumptionKwh != null && input.gridConsumptionKwh != null
            ? round(input.gridConsumptionKwh + selfConsumptionKwh, 1)
            : null,
        effectiveTariff: effectiveTariff != null ? round(effectiveTariff, 4) : null,
        tariffMethod,
        selfConsumptionValue: selfConsumptionValue != null ? round(selfConsumptionValue) : null,
        realSavings: round(compensationValue + (selfConsumptionValue ?? 0)),
    };
}

const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: LOCAL_TZ });

function isoDay(date: Date) {
    return date.toISOString().slice(0, 10);
}

/** Dias do ciclo: da leitura anterior (inclusive) até a atual (exclusive). */
export function cycleDays(from: Date, to: Date): string[] {
    const days: string[] = [];
    const cursor = new Date(`${isoDay(from)}T12:00:00Z`);
    const end = isoDay(to);
    while (isoDay(cursor) < end && days.length < 70) {
        days.push(isoDay(cursor));
        cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return days;
}

const num = (value: unknown): number | null => (value == null ? null : Number.isFinite(Number(value)) ? Number(value) : null);

/**
 * UC onde a usina está fisicamente ligada: a que distribui créditos no rateio; senão a única
 * geradora; com várias geradoras sem rateio, a de maior saldo de créditos na última fatura.
 */
export async function findHostUnitId(prisma: PrismaClient, plantId: string): Promise<string | null> {
    const units = await prisma.consumerUnit.findMany({
        where: { plantId, deletedAt: null },
        select: { id: true, isGenerator: true },
    });
    const ids = new Set(units.map((u) => u.id));
    const allocations = await prisma.creditAllocation.findMany({
        where: { plantId, isActive: true },
        select: { fromId: true, toId: true },
    });
    const fromCount = new Map<string, number>();
    for (const a of allocations) {
        if (ids.has(a.fromId) && a.fromId !== a.toId) fromCount.set(a.fromId, (fromCount.get(a.fromId) ?? 0) + 1);
    }
    if (fromCount.size > 0) return [...fromCount.entries()].sort((a, b) => b[1] - a[1])[0][0];

    const generators = units.filter((u) => u.isGenerator);
    if (generators.length === 1) return generators[0].id;
    if (generators.length === 0) return null;

    let best: { id: string; credits: number } | null = null;
    for (const g of generators) {
        const last = await prisma.energyBill.findFirst({
            where: { consumerUnitId: g.id },
            orderBy: [{ referenceYear: 'desc' }, { referenceMonth: 'desc' }],
            select: { currentCreditsKwh: true },
        });
        const credits = num(last?.currentCreditsKwh) ?? -1;
        if (!best || credits > best.credits) best = { id: g.id, credits };
    }
    return best?.id ?? null;
}

/** Calcula e grava o balanço de uma fatura. */
export async function computeBillEnergyBalance(prisma: PrismaClient, billId: string): Promise<EnergyBalance | null> {
    const bill = await prisma.energyBill.findUnique({ where: { id: billId }, include: { consumerUnit: true } });
    if (!bill) return null;

    const compensation = num(bill.estimatedSavings);
    const saveSimple = async (balance: EnergyBalance) => {
        await prisma.energyBill.update({
            where: { id: bill.id },
            data: {
                realSavings: balance.realSavings,
                selfConsumptionKwh: null,
                energyBalance: balance as unknown as Prisma.InputJsonValue,
            },
        });
        return balance;
    };

    const emptyBalance = (status: EnergyBalance['status']): EnergyBalance => ({
        ...computeBalance({
            billingDays: 0, dailyGenerationKwh: new Map(), gridConsumptionKwh: null, injectedFromBillKwh: null,
            plantCompensatedKwh: null, plantCreditDeltaKwh: null, compensationValue: compensation,
            compensatedKwh: null, tariffTe: null, tariffTusd: null,
        }),
        status,
    });

    // UC só consumidora, ou beneficiária da usina (não é onde ela está ligada): economia real = compensação.
    // A geração da usina entra uma vez só, na UC hospedeira.
    if (!bill.consumerUnit?.isGenerator) return saveSimple(emptyBalance('ok'));
    const hostUnitId = bill.plantId ? await findHostUnitId(prisma, bill.plantId) : null;
    if (hostUnitId && hostUnitId !== bill.consumerUnitId) return saveSimple(emptyBalance('ok'));
    if (!bill.readingPeriodFrom || !bill.readingPeriodTo) return saveSimple(emptyBalance('missing_reading_period'));

    const days = cycleDays(bill.readingPeriodFrom, bill.readingPeriodTo);
    const billingDays = bill.billingDays ?? days.length;

    const inverters = await prisma.inverter.findMany({ where: { plantId: bill.plantId, deletedAt: null }, select: { id: true } });
    const daily = new Map<string, number>();
    if (inverters.length > 0 && days.length > 0) {
        const units = await prisma.generationUnit.findMany({
            where: {
                inverterId: { in: inverters.map((i) => i.id) },
                generationUnitType: 'day',
                timestamp: {
                    gte: new Date(`${days[0]}T00:00:00-03:00`),
                    lt: new Date(`${days[days.length - 1]}T23:59:59-03:00`),
                },
            },
            select: { inverterId: true, energy: true, timestamp: true },
        });
        // Mesmo dia pode ter registro do backfill e do sync ao vivo: fica o maior por inversor.
        const perInverterDay = new Map<string, number>();
        for (const unit of units) {
            const key = `${unit.inverterId}|${localDay.format(unit.timestamp)}`;
            perInverterDay.set(key, Math.max(perInverterDay.get(key) ?? 0, Number(unit.energy) || 0));
        }
        const daySet = new Set(days);
        for (const [key, kwh] of perInverterDay) {
            const day = key.split('|')[1];
            if (daySet.has(day)) daily.set(day, (daily.get(day) ?? 0) + kwh);
        }
    }

    // Créditos da usina no mesmo mês de referência (todas as UCs que recebem a geração dela).
    const plantBills = await prisma.energyBill.findMany({
        where: {
            plantId: bill.plantId,
            OR: [
                { referenceYear: bill.referenceYear, referenceMonth: bill.referenceMonth },
                bill.referenceMonth === 1
                    ? { referenceYear: bill.referenceYear - 1, referenceMonth: 12 }
                    : { referenceYear: bill.referenceYear, referenceMonth: bill.referenceMonth - 1 },
            ],
        },
        select: { consumerUnitId: true, referenceMonth: true, compensatedEnergyKwh: true, currentCreditsKwh: true },
    });
    const current = plantBills.filter((b) => b.referenceMonth === bill.referenceMonth);
    const previousByUnit = new Map(plantBills.filter((b) => b.referenceMonth !== bill.referenceMonth).map((b) => [b.consumerUnitId, b]));
    const plantCompensatedKwh = current.some((b) => b.compensatedEnergyKwh != null)
        ? current.reduce((sum, b) => sum + (num(b.compensatedEnergyKwh) ?? 0), 0)
        : null;
    let plantCreditDeltaKwh: number | null = 0;
    for (const b of current) {
        const prev = previousByUnit.get(b.consumerUnitId);
        const now = num(b.currentCreditsKwh);
        const before = num(prev?.currentCreditsKwh);
        if (now == null || before == null) { plantCreditDeltaKwh = null; break; }
        plantCreditDeltaKwh += now - before;
    }

    const balance = computeBalance({
        billingDays,
        dailyGenerationKwh: daily,
        gridConsumptionKwh: num(bill.consumptionKwh),
        injectedFromBillKwh: num(bill.injectedEnergyKwh),
        plantCompensatedKwh,
        plantCreditDeltaKwh,
        compensationValue: compensation,
        compensatedKwh: num(bill.compensatedEnergyKwh),
        tariffTe: num(bill.tariffTeValue),
        tariffTusd: num(bill.tariffTusdValue),
    });

    await prisma.energyBill.update({
        where: { id: bill.id },
        data: {
            energyBalance: balance as unknown as Prisma.InputJsonValue,
            realSavings: balance.realSavings,
            selfConsumptionKwh: balance.selfConsumptionKwh,
            ...(balance.generationKwh != null ? { monitoredGenerationKwh: balance.generationKwh } : {}),
            ...(balance.realConsumptionKwh != null ? { realConsumptionKwh: balance.realConsumptionKwh } : {}),
        },
    });
    return balance;
}

/** Recalcula o balanço de todas as faturas (idempotente). */
export async function recomputeAllEnergyBalances(prisma: PrismaClient): Promise<{ total: number; ok: number }> {
    const bills = await prisma.energyBill.findMany({ select: { id: true } });
    let ok = 0;
    for (const { id } of bills) {
        try {
            const balance = await computeBillEnergyBalance(prisma, id);
            if (balance?.status === 'ok' && balance.selfConsumptionKwh != null) ok++;
        } catch (error) {
            console.error(`[energy-balance] Falha na fatura ${id}:`, error);
        }
    }
    return { total: bills.length, ok };
}
