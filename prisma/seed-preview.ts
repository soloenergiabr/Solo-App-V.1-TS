import { createHash, randomBytes } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaClient } from '../src/app/generated/prisma';

/**
 * Adds synthetic, clearly-labeled records to the Replit development database.
 * Run manually with PREVIEW_SEED_ALLOW=1. Never called by app startup or deploy.
 */
const prisma = new PrismaClient();
const ADMIN_EMAIL = 'demo-admin@solo-preview.invalid';
const CLIENT_EMAIL = 'demo-client@solo-preview.invalid';
const DEMO_SOURCE = 'preview_demo';
const BR_TZ = 'America/Sao_Paulo';

function brDateKey(date: Date) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: BR_TZ,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(date);
    const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}`;
}

function monthDate(offset: number) {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: BR_TZ,
        year: 'numeric',
        month: 'numeric',
    }).formatToParts(now);
    const year = Number(parts.find((part) => part.type === 'year')?.value);
    const month = Number(parts.find((part) => part.type === 'month')?.value);
    return new Date(Date.UTC(year, month - 1 + offset, 1, 12));
}

async function ensureClient(
    email: string,
    name: string,
    cpfCnpj: string,
    indicationCode: string,
    status: 'lead' | 'client' | 'inactive',
) {
    return prisma.client.upsert({
        where: { email },
        update: {
            name,
            cpfCnpj,
            indicationCode,
            status,
            deletedAt: null,
        },
        create: {
            name,
            email,
            cpfCnpj,
            indicationCode,
            status,
            soloCoinBalance: 0,
        },
    });
}

async function main() {
    if (process.env.NODE_ENV === 'production' || process.env.PREVIEW_SEED_ALLOW !== '1') {
        throw new Error('Preview seed blocked. Run it explicitly in development with PREVIEW_SEED_ALLOW=1.');
    }

    const previewPassword = `Preview-${randomBytes(18).toString('base64url')}!9`;
    const passwordHash = await bcrypt.hash(previewPassword, 12);
    const now = new Date();

    const summary = await prisma.$transaction(async (tx) => {
        const demoClient = await tx.client.upsert({
            where: { email: CLIENT_EMAIL },
            update: {
                name: 'Cliente Demonstração Solar',
                cpfCnpj: 'PREVIEW-CLIENT-001',
                indicationCode: 'PREVIEW-SOLO-001',
                status: 'client',
                soloCoinBalance: 275,
                avgEnergyCost: 580,
                deletedAt: null,
            },
            create: {
                name: 'Cliente Demonstração Solar',
                email: CLIENT_EMAIL,
                cpfCnpj: 'PREVIEW-CLIENT-001',
                indicationCode: 'PREVIEW-SOLO-001',
                status: 'client',
                soloCoinBalance: 275,
                avgEnergyCost: 580,
                address: 'Endereço de demonstração',
            },
        });

        const leadClient = await ensureClient(
            'demo-lead@solo-preview.invalid',
            'Lead de Demonstração',
            'PREVIEW-LEAD-001',
            'PREVIEW-LEAD-001',
            'lead',
        );
        await ensureClient(
            'demo-inactive@solo-preview.invalid',
            'Cliente Inativo de Demonstração',
            'PREVIEW-INACTIVE-001',
            'PREVIEW-INACTIVE-001',
            'inactive',
        );

        const adminPermissions = [
            'read_users', 'create_user', 'update_user', 'delete_user', 'manage_roles', 'manage_permissions',
            'read_inverters', 'create_inverter', 'update_inverter', 'delete_inverter',
            'read_generation_data', 'create_generation_unit', 'update_generation_unit', 'delete_generation_unit', 'sync_generation_data',
            'read_clients', 'create_client', 'update_client', 'delete_client',
            'read_analytics', 'read_dashboard', 'manage_system', 'view_logs', 'manage_settings',
        ];

        await tx.user.upsert({
            where: { email: ADMIN_EMAIL },
            update: {
                name: 'Administrador de Demonstração',
                password: passwordHash,
                roles: ['master'],
                permissions: adminPermissions,
                isActive: true,
                clientId: null,
            },
            create: {
                email: ADMIN_EMAIL,
                name: 'Administrador de Demonstração',
                password: passwordHash,
                roles: ['master'],
                permissions: adminPermissions,
                isActive: true,
            },
        });

        await tx.user.upsert({
            where: { email: CLIENT_EMAIL },
            update: {
                name: 'Usuário de Demonstração',
                password: passwordHash,
                roles: ['user'],
                permissions: ['read_inverters', 'read_generation_data', 'read_dashboard'],
                clientId: demoClient.id,
                isActive: true,
            },
            create: {
                email: CLIENT_EMAIL,
                name: 'Usuário de Demonstração',
                password: passwordHash,
                roles: ['user'],
                permissions: ['read_inverters', 'read_generation_data', 'read_dashboard'],
                clientId: demoClient.id,
                isActive: true,
            },
        });

        const plant = await tx.plant.findFirst({
            where: { clientId: demoClient.id, name: '[DEMO] Usina Solar Centro' },
        }).then(async (found) => found ?? tx.plant.create({
            data: {
                clientId: demoClient.id,
                name: '[DEMO] Usina Solar Centro',
                provider: 'manual',
                installedPowerKw: 12.5,
                totalEnergyKwh: 9800,
                city: 'Fortaleza',
                state: 'CE',
                timezone: BR_TZ,
                validationStatus: 'approved',
                providerMetadata: { previewOnly: true },
            },
        }));

        const pendingPlant = await tx.plant.findFirst({
            where: { clientId: demoClient.id, name: '[DEMO] Projeto em análise' },
        }).then(async (found) => found ?? tx.plant.create({
            data: {
                clientId: demoClient.id,
                name: '[DEMO] Projeto em análise',
                provider: 'manual',
                installedPowerKw: 6.4,
                city: 'Caucaia',
                state: 'CE',
                timezone: BR_TZ,
                validationStatus: 'pending_review',
                providerMetadata: { previewOnly: true },
            },
        }));

        const inverter = await tx.inverter.findFirst({
            where: { clientId: demoClient.id, providerId: 'PREVIEW-INVERTER-001' },
        }).then(async (found) => found ?? tx.inverter.create({
            data: {
                clientId: demoClient.id,
                plantId: plant.id,
                name: '[DEMO] Inversor 12,5 kW',
                provider: 'manual',
                providerId: 'PREVIEW-INVERTER-001',
                manufacturer: 'Simulador local',
                modelName: 'Preview only',
                nominalPowerKw: 12.5,
                timezone: BR_TZ,
                syncEnabled: false,
                lastSyncStatus: 'preview',
            },
        }));

        const generatorUnit = await tx.consumerUnit.findFirst({
            where: { clientId: demoClient.id, name: '[DEMO] Unidade geradora' },
        }).then(async (found) => found ?? tx.consumerUnit.create({
            data: {
                clientId: demoClient.id,
                plantId: plant.id,
                name: '[DEMO] Unidade geradora',
                isGenerator: true,
                isConsumer: false,
                accountHolder: 'Cliente Demonstração Solar',
                clientNumber: 'DEMO-GERADORA-001',
                installationNumber: 'DEMO-INST-001',
                distributor: 'Enel CE (dados fictícios)',
                city: 'Fortaleza',
                state: 'CE',
                status: 'active',
                validationStatus: 'approved',
            },
        }));

        const consumerUnit = await tx.consumerUnit.findFirst({
            where: { clientId: demoClient.id, name: '[DEMO] Unidade residencial' },
        }).then(async (found) => found ?? tx.consumerUnit.create({
            data: {
                clientId: demoClient.id,
                plantId: plant.id,
                name: '[DEMO] Unidade residencial',
                isGenerator: false,
                isConsumer: true,
                accountHolder: 'Cliente Demonstração Solar',
                clientNumber: 'DEMO-CONSUMO-001',
                installationNumber: 'DEMO-INST-002',
                distributor: 'Enel CE (dados fictícios)',
                city: 'Fortaleza',
                state: 'CE',
                status: 'active',
                validationStatus: 'approved',
            },
        }));

        const pendingUnit = await tx.consumerUnit.findFirst({
            where: { clientId: demoClient.id, name: '[DEMO] Unidade aguardando aprovação' },
        }).then(async (found) => found ?? tx.consumerUnit.create({
            data: {
                clientId: demoClient.id,
                plantId: pendingPlant.id,
                name: '[DEMO] Unidade aguardando aprovação',
                isGenerator: false,
                isConsumer: true,
                accountHolder: 'Cliente Demonstração Solar',
                clientNumber: 'DEMO-PENDING-001',
                distributor: 'Enel CE (dados fictícios)',
                city: 'Caucaia',
                state: 'CE',
                status: 'pending_review',
                validationStatus: 'pending_review',
            },
        }));

        const currentDateKey = brDateKey(now);
        const bucketMs = 5 * 60 * 1000;
        const latestBucket = Math.floor(now.getTime() / bucketMs) * bucketMs;
        const realTimeCount = 18;
        for (let index = 0; index < realTimeCount; index += 1) {
            const timestamp = new Date(latestBucket - (realTimeCount - 1 - index) * bucketMs);
            const curve = Math.max(0.15, Math.sin((index / (realTimeCount - 1)) * Math.PI));
            const power = Number((1.1 + curve * 3.2).toFixed(3));
            await tx.generationUnit.upsert({
                where: {
                    inverterId_generationUnitType_providerRecordId: {
                        inverterId: inverter.id,
                        generationUnitType: 'real_time',
                        providerRecordId: `preview-${currentDateKey}-realtime-${index}`,
                    },
                },
                update: {
                    power,
                    energy: Number((power * (index + 1) / 12).toFixed(3)),
                    timestamp,
                    source: DEMO_SOURCE,
                    rawPayload: { previewOnly: true },
                },
                create: {
                    inverterId: inverter.id,
                    generationUnitType: 'real_time',
                    providerRecordId: `preview-${currentDateKey}-realtime-${index}`,
                    power,
                    energy: Number((power * (index + 1) / 12).toFixed(3)),
                    timestamp,
                    source: DEMO_SOURCE,
                    rawPayload: { previewOnly: true },
                },
            });
        }

        for (let offset = -59; offset <= 0; offset += 1) {
            const date = new Date(now);
            date.setUTCDate(date.getUTCDate() + offset);
            const dateKey = brDateKey(date);
            const energy = Number((18 + Math.max(0, Math.sin((offset + 59) / 59 * Math.PI)) * 14).toFixed(2));
            await tx.generationUnit.upsert({
                where: {
                    inverterId_generationUnitType_providerRecordId: {
                        inverterId: inverter.id,
                        generationUnitType: 'day',
                        providerRecordId: `preview-day-${dateKey}`,
                    },
                },
                update: { power: 7.8, energy, timestamp: date, source: DEMO_SOURCE },
                create: {
                    inverterId: inverter.id,
                    generationUnitType: 'day',
                    providerRecordId: `preview-day-${dateKey}`,
                    power: 7.8,
                    energy,
                    timestamp: date,
                    source: DEMO_SOURCE,
                    rawPayload: { previewOnly: true },
                },
            });
        }

        for (let offset = -11; offset <= 0; offset += 1) {
            const date = monthDate(offset);
            const dateKey = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
            const energy = 620 + (offset + 11) * 22;
            await tx.generationUnit.upsert({
                where: {
                    inverterId_generationUnitType_providerRecordId: {
                        inverterId: inverter.id,
                        generationUnitType: 'month',
                        providerRecordId: `preview-month-${dateKey}`,
                    },
                },
                update: { power: 9.2, energy, timestamp: date, source: DEMO_SOURCE },
                create: {
                    inverterId: inverter.id,
                    generationUnitType: 'month',
                    providerRecordId: `preview-month-${dateKey}`,
                    power: 9.2,
                    energy,
                    timestamp: date,
                    source: DEMO_SOURCE,
                    rawPayload: { previewOnly: true },
                },
            });
        }

        for (const year of [2024, 2025, 2026]) {
            const date = new Date(Date.UTC(year, 0, 1, 12));
            await tx.generationUnit.upsert({
                where: {
                    inverterId_generationUnitType_providerRecordId: {
                        inverterId: inverter.id,
                        generationUnitType: 'year',
                        providerRecordId: `preview-year-${year}`,
                    },
                },
                update: { power: 9.2, energy: 7800 + (year - 2024) * 650, timestamp: date, source: DEMO_SOURCE },
                create: {
                    inverterId: inverter.id,
                    generationUnitType: 'year',
                    providerRecordId: `preview-year-${year}`,
                    power: 9.2,
                    energy: 7800 + (year - 2024) * 650,
                    timestamp: date,
                    source: DEMO_SOURCE,
                    rawPayload: { previewOnly: true },
                },
            });
        }

        for (let offset = -11; offset <= 0; offset += 1) {
            const date = monthDate(offset);
            const month = date.getUTCMonth() + 1;
            const year = date.getUTCFullYear();
            const consumptionKwh = 520 + ((offset + 12) % 5) * 28;
            const injectedEnergyKwh = 460 + ((offset + 11) % 6) * 24;
            const totalBillValue = 160 + ((offset + 12) % 4) * 19;
            const isCurrentMonth = offset === 0;
            const paymentStatus = isCurrentMonth ? 'a_pagar' : offset === -1 ? 'vencida' : 'paga';
            const billStatus = isCurrentMonth ? 'pending_review' : 'approved';
            const billDate = new Date(Date.UTC(year, month - 1, 1, 12));
            const dueDate = new Date(Date.UTC(year, month - 1, 18, 12));

            await tx.consumption.upsert({
                where: { clientId_competenceDate: { clientId: demoClient.id, competenceDate: billDate } },
                update: { consumptionKwh, injectedEnergyKwh, tariffPerKwh: 0.92, totalBillValue },
                create: {
                    clientId: demoClient.id,
                    competenceDate: billDate,
                    consumptionKwh,
                    injectedEnergyKwh,
                    tariffPerKwh: 0.92,
                    totalBillValue,
                },
            });

            await tx.energyBill.upsert({
                where: {
                    consumerUnitId_referenceMonth_referenceYear: {
                        consumerUnitId: consumerUnit.id,
                        referenceMonth: month,
                        referenceYear: year,
                    },
                },
                update: {
                    consumptionKwh,
                    realConsumptionKwh: consumptionKwh + 145,
                    injectedEnergyKwh,
                    compensatedEnergyKwh: Math.min(consumptionKwh, injectedEnergyKwh),
                    totalBillValue,
                    amountDue: totalBillValue,
                    estimatedSavings: Number((injectedEnergyKwh * 0.62).toFixed(2)),
                    paymentStatus,
                    status: billStatus,
                    dueDate,
                },
                create: {
                    clientId: demoClient.id,
                    plantId: plant.id,
                    consumerUnitId: consumerUnit.id,
                    competenceDate: billDate,
                    referenceMonth: month,
                    referenceYear: year,
                    accountHolder: 'Cliente Demonstração Solar',
                    accountNumber: 'DEMO-CONTA-001',
                    clientNumber: 'DEMO-CONSUMO-001',
                    instalationNumber: 'DEMO-INST-002',
                    distributor: 'Enel CE (dados fictícios)',
                    consumerClass: 'Residencial',
                    tariffModality: 'Convencional',
                    billingDays: 30,
                    readingPeriodFrom: billDate,
                    readingPeriodTo: dueDate,
                    monitoredGenerationKwh: 760,
                    billedConsumptionKwh: consumptionKwh,
                    consumptionKwh,
                    realConsumptionKwh: consumptionKwh + 145,
                    injectedEnergyKwh,
                    compensatedEnergyKwh: Math.min(consumptionKwh, injectedEnergyKwh),
                    previousCreditsKwh: 120,
                    currentCreditsKwh: Math.max(0, injectedEnergyKwh - consumptionKwh),
                    totalBillValue,
                    totalAmount: totalBillValue,
                    energyCost: totalBillValue * 0.62,
                    availabilityCost: 29.9,
                    publicLightingCost: 18.4,
                    icmsCost: totalBillValue * 0.12,
                    pisCofinsCost: totalBillValue * 0.04,
                    tariffPerKwh: 0.92,
                    estimatedSavings: Number((injectedEnergyKwh * 0.62).toFixed(2)),
                    billScore: 92,
                    status: billStatus,
                    paymentStatus,
                    dueDate,
                    amountDue: totalBillValue,
                    paidAt: paymentStatus === 'paga' ? dueDate : null,
                    aiAnalysis: 'Dados fictícios de demonstração; não representam uma fatura real.',
                    alerts: isCurrentMonth ? [{ type: 'info', message: 'Fatura sintética em análise.' }] : [],
                },
            });
        }

        await tx.investment.upsert({
            where: { id: 'preview-investment-001' },
            update: { totalInvested: 48000, monthlyReturn: 420 },
            create: {
                id: 'preview-investment-001',
                clientId: demoClient.id,
                totalInvested: 48000,
                startDate: new Date(Date.UTC(2024, 2, 1, 12)),
                expectedPayoff: new Date(Date.UTC(2031, 2, 1, 12)),
                monthlyReturn: 420,
            },
        });

        await tx.creditAllocation.upsert({
            where: { id: 'preview-allocation-001' },
            update: {
                allocationPercentage: 100,
                isActive: true,
                enelSyncStatus: 'draft',
            },
            create: {
                id: 'preview-allocation-001',
                clientId: demoClient.id,
                plantId: plant.id,
                fromId: generatorUnit.id,
                toId: consumerUnit.id,
                allocationPercentage: 100,
                isActive: true,
                enelSyncStatus: 'draft',
                startsAt: new Date(Date.UTC(2026, 0, 1)),
                effectiveDate: new Date(Date.UTC(2026, 0, 1)),
            },
        });

        const offerSpecs = [
            {
                id: 'preview-offer-energy-audit',
                title: '[DEMO] Avaliação de energia solar',
                description: 'Oferta fictícia para testar a área de benefícios.',
                partner: 'Parceiro de demonstração',
                cost: 80,
                discount: '20% OFF',
                originalPrice: 250,
                promoPrice: 200,
                confirmationCode: 'DEMO20',
            },
            {
                id: 'preview-offer-installation',
                title: '[DEMO] Revisão do sistema solar',
                description: 'Benefício sintético para navegação e resgate.',
                partner: 'Oficina Solar Demo',
                cost: 120,
                discount: 'R$ 50 de desconto',
                originalPrice: 300,
                promoPrice: 250,
                confirmationCode: 'DEMO50',
            },
        ];

        for (const offer of offerSpecs) {
            await tx.offer.upsert({
                where: { id: offer.id },
                update: {
                    title: offer.title,
                    description: offer.description,
                    partner: offer.partner,
                    cost: offer.cost,
                    discount: offer.discount,
                    originalPrice: offer.originalPrice,
                    promoPrice: offer.promoPrice,
                    confirmationCode: offer.confirmationCode,
                    isActive: true,
                },
                create: {
                    ...offer,
                    isActive: true,
                    maxRedemptionsPerClient: 1,
                    validFrom: new Date(Date.UTC(2026, 0, 1)),
                    validTo: new Date(Date.UTC(2027, 11, 31)),
                },
            });
        }

        await tx.offerRedemption.upsert({
            where: { redemptionCode: 'PREV01' },
            update: { status: 'pending', expiresAt: new Date(Date.now() + 45 * 86400000) },
            create: {
                redemptionCode: 'PREV01',
                offerId: 'preview-offer-energy-audit',
                clientId: demoClient.id,
                status: 'pending',
                expiresAt: new Date(Date.now() + 45 * 86400000),
            },
        });

        for (const [id, type, amount, description] of [
            ['preview-transaction-001', 'indication_reward', 150, 'Bônus de indicação de demonstração'],
            ['preview-transaction-002', 'manual_adjustment', 200, 'Crédito inicial de demonstração'],
            ['preview-transaction-003', 'offer_redemption', -80, 'Resgate de benefício de demonstração'],
        ] as const) {
            await tx.transaction.upsert({
                where: { id },
                update: { type, amount, description },
                create: { id, clientId: demoClient.id, type, amount, description },
            });
        }

        await tx.indication.upsert({
            where: { jestorId: 'PREVIEW-INDICATION-001' },
            update: {
                referrerId: demoClient.id,
                referredId: leadClient.id,
                status: 'pending',
                projectValue: 32000,
            },
            create: {
                jestorId: 'PREVIEW-INDICATION-001',
                referrerId: demoClient.id,
                referredId: leadClient.id,
                status: 'pending',
                projectValue: 32000,
            },
        });

        const faqItems = [
            ['[DEMO] Como acompanho minha geração?', 'A curva de potência e o histórico desta conta usam registros sintéticos para demonstração.', 'energia'],
            ['[DEMO] Como funciona o rateio?', 'A unidade geradora está distribuindo créditos fictícios para a unidade residencial.', 'rateio'],
            ['[DEMO] Como vejo minha economia?', 'Os valores exibidos nas contas de demonstração são estimativas sintéticas.', 'contas'],
            ['[DEMO] Estes dados são reais?', 'Não. Os registros com o prefixo [DEMO] foram criados apenas para testar o Preview.', 'geral'],
        ];

        for (const [question, answer, category] of faqItems) {
            const existingFaq = await tx.fAQ.findFirst({ where: { question } });
            if (existingFaq) {
                await tx.fAQ.update({ where: { id: existingFaq.id }, data: { answer, category, isActive: true } });
            } else {
                await tx.fAQ.create({ data: { question, answer, category, isActive: true } });
            }
        }

        await tx.clubSettings.upsert({
            where: { id: 'default' },
            update: {},
            create: {
                id: 'default',
                referralRewardPercent: 5,
                coinsDescription: 'Saldo de demonstração; sem valor financeiro.',
            },
        });

        const activeChargeRule = await tx.chargeRule.upsert({
            where: { consumerUnitId: consumerUnit.id },
            update: { mode: 'per_kwh', pricePerKwh: 0.68, isActive: true, notes: 'Regra sintética de demonstração.' },
            create: {
                clientId: demoClient.id,
                consumerUnitId: consumerUnit.id,
                mode: 'per_kwh',
                pricePerKwh: 0.68,
                dueDayOfMonth: 20,
                isActive: true,
                notes: 'Regra sintética de demonstração.',
            },
        });

        const currentMonth = monthDate(0);
        const currentBill = await tx.energyBill.findUnique({
            where: {
                consumerUnitId_referenceMonth_referenceYear: {
                    consumerUnitId: consumerUnit.id,
                    referenceMonth: currentMonth.getUTCMonth() + 1,
                    referenceYear: currentMonth.getUTCFullYear(),
                },
            },
            select: { id: true },
        });

        await tx.charge.upsert({
            where: {
                consumerUnitId_referenceYear_referenceMonth: {
                    consumerUnitId: consumerUnit.id,
                    referenceYear: currentMonth.getUTCFullYear(),
                    referenceMonth: currentMonth.getUTCMonth() + 1,
                },
            },
            update: {
                amount: 98.5,
                mode: 'per_kwh',
                status: 'draft',
                notes: 'Cobrança fictícia de demonstração.',
            },
            create: {
                clientId: demoClient.id,
                consumerUnitId: consumerUnit.id,
                energyBillId: currentBill?.id,
                chargeRuleId: activeChargeRule.id,
                referenceMonth: currentMonth.getUTCMonth() + 1,
                referenceYear: currentMonth.getUTCFullYear(),
                mode: 'per_kwh',
                basisKwh: 145,
                pricePerKwh: 0.68,
                amount: 98.5,
                dueDate: new Date(Date.UTC(currentMonth.getUTCFullYear(), currentMonth.getUTCMonth(), 20, 12)),
                status: 'draft',
                payerName: 'Pagador de Demonstração',
                payerEmail: 'pagador@solo-preview.invalid',
                notes: 'Cobrança fictícia de demonstração.',
            },
        });

        const tokenHash = createHash('sha256').update('solo-preview-invite-only').digest('hex');
        await tx.payerInvite.upsert({
            where: { tokenHash },
            update: { status: 'pending', expiresAt: new Date(Date.now() + 7 * 86400000) },
            create: {
                clientId: demoClient.id,
                consumerUnitId: consumerUnit.id,
                name: 'Pagador de Demonstração',
                email: 'pagador@solo-preview.invalid',
                tokenHash,
                expiresAt: new Date(Date.now() + 7 * 86400000),
                status: 'pending',
            },
        });

        await tx.faturapiConnection.upsert({
            where: { faturapiConnectionId: 'PREVIEW-CONNECTION-NOT-LIVE' },
            update: {
                source: 'preview_demo',
                status: 'needs_credentials',
                credentialsHint: 'Demonstração local; sem credenciais ou conexão ativa.',
            },
            create: {
                faturapiConnectionId: 'PREVIEW-CONNECTION-NOT-LIVE',
                clientId: demoClient.id,
                source: 'preview_demo',
                status: 'needs_credentials',
                credentialsHint: 'Demonstração local; sem credenciais ou conexão ativa.',
            },
        });

        await tx.faturapiWebhookEvent.upsert({
            where: { eventId: 'PREVIEW-EVENT-NOT-LIVE' },
            update: { status: 'received', payload: { previewOnly: true, note: 'Evento sintético; não veio da Faturapi.' } },
            create: {
                eventId: 'PREVIEW-EVENT-NOT-LIVE',
                type: 'preview.invoice.received',
                status: 'received',
                payload: { previewOnly: true, note: 'Evento sintético; não veio da Faturapi.' },
            },
        });

        await tx.notification.upsert({
            where: { dedupeKey: 'preview-demo-welcome' },
            update: {
                title: 'Bem-vindo ao Preview de demonstração',
                body: 'Os dados marcados como [DEMO] são fictícios e servem apenas para testar a navegação.',
                clientId: demoClient.id,
            },
            create: {
                clientId: demoClient.id,
                type: 'preview_demo',
                title: 'Bem-vindo ao Preview de demonstração',
                body: 'Os dados marcados como [DEMO] são fictícios e servem apenas para testar a navegação.',
                link: '/dashboard',
                dedupeKey: 'preview-demo-welcome',
                channels: [],
            },
        });

        // Keep a pending approval visible in the admin workflow.
        await tx.consumerUnit.update({
            where: { id: pendingUnit.id },
            data: { validationStatus: 'pending_review', status: 'pending_review' },
        });

        return {
            demoClientId: demoClient.id,
            plants: 2,
            consumerUnits: 3,
            realtimePoints: realTimeCount,
            dailyPoints: 60,
            monthlyPoints: 12,
            yearlyPoints: 3,
            billMonths: 12,
        };
    });

    console.log('Synthetic Preview data created/updated in the development database only.');
    console.log(JSON.stringify(summary, null, 2));
    console.log(`Admin login: ${ADMIN_EMAIL}`);
    console.log(`Client login: ${CLIENT_EMAIL}`);
    console.log(`Temporary password for both demo accounts: ${previewPassword}`);
}

main()
    .catch((error) => {
        console.error('Preview seed failed:', error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
