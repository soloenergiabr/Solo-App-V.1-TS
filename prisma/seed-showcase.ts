import { randomUUID } from 'crypto';
import * as bcrypt from 'bcryptjs';
import type { PrismaClient } from '../src/app/generated/prisma';

// Idempotent onboarding of the admin account and the client Deda Studart
// (Usina Croa dos Cocos + Casa Fortaleza). Passwords are only set on creation,
// so a password changed by the user is never overwritten on the next deploy.
// Initial passwords come from SHOWCASE_ADMIN_PASSWORD / SHOWCASE_CLIENT_PASSWORD;
// without them the corresponding login is not created.
const ADMIN_EMAIL = 'mateus@soloenergia.com.br';
const CLIENT_EMAIL = 'deda@exxapar.com.br';
const HOYMILES_STATION_ID = '13245880';

export async function seedShowcase(prisma: PrismaClient) {
    const master = await prisma.user.findFirst({ where: { roles: { has: 'master' } } });
    const masterPerms = master?.permissions ?? [];

    const admin = await prisma.user.findUnique({ where: { email: ADMIN_EMAIL } });
    if (!admin && process.env.SHOWCASE_ADMIN_PASSWORD) {
        await prisma.user.create({ data: { id: `user_${randomUUID()}`, email: ADMIN_EMAIL, name: 'Mateus Sombra Maia', password: await bcrypt.hash(process.env.SHOWCASE_ADMIN_PASSWORD, 10), roles: ['master'], permissions: masterPerms } });
    } else if (admin && !admin.roles?.includes('master')) {
        await prisma.user.update({ where: { id: admin.id }, data: { roles: Array.from(new Set([...(admin.roles ?? []), 'master'])), permissions: Array.from(new Set([...(admin.permissions ?? []), ...masterPerms])) } });
    }

    const client = await prisma.client.upsert({
        where: { email: CLIENT_EMAIL },
        update: {},
        create: { name: 'Deda Studart', email: CLIENT_EMAIL, cpfCnpj: 'PENDENTE-DEDA-STUDART', indicationCode: 'DEDA2026', status: 'client' },
    });

    const user = await prisma.user.findUnique({ where: { email: CLIENT_EMAIL } });
    if (!user && process.env.SHOWCASE_CLIENT_PASSWORD) {
        await prisma.user.create({ data: { id: `user_${randomUUID()}`, email: CLIENT_EMAIL, name: 'Deda Studart', password: await bcrypt.hash(process.env.SHOWCASE_CLIENT_PASSWORD, 10), roles: ['user'], clientId: client.id } });
    }

    let plant = await prisma.plant.findFirst({ where: { clientId: client.id, name: 'Usina Croa dos Cocos' } });
    if (!plant) {
        plant = await prisma.plant.create({ data: {
            clientId: client.id, name: 'Usina Croa dos Cocos', provider: 'hoymiles', installedPowerKw: 42.9,
            city: 'Croa dos Cocos', state: 'CE', timezone: 'America/Fortaleza', validationStatus: 'approved',
            providerMetadata: { modules: '60x Canadian Solar 715 Wp', inverters: '15x microinversor Hoymiles', modulesCount: 60, moduleWp: 715, microinverters: 15 },
        } });
    }

    if (!plant.providerPlantId) {
        plant = await prisma.plant.update({ where: { id: plant.id }, data: { providerPlantId: HOYMILES_STATION_ID, providerStatus: 'ACTIVE' } });
    }
    const inverter = await prisma.inverter.findFirst({ where: { clientId: client.id, provider: 'hoymiles', providerId: HOYMILES_STATION_ID } });
    if (!inverter) {
        // No per-inverter credentials: the Hoymiles repository falls back to the installer account (HOYMILES_ADMIN_*).
        await prisma.inverter.create({ data: {
            clientId: client.id, plantId: plant.id, provider: 'hoymiles', providerId: HOYMILES_STATION_ID,
            providerPlantId: HOYMILES_STATION_ID, providerPlantName: 'Croa dos Cocos', name: 'Croa dos Cocos — 15x Hoymiles',
            manufacturer: 'Hoymiles', nominalPowerKw: 30, timezone: 'America/Fortaleza', syncEnabled: true,
        } });
    }

    // Second plant on site (27 kWp, inverter without integration): registered for control only.
    const plant2 = await prisma.plant.findFirst({ where: { clientId: client.id, name: 'Usina Croa dos Cocos II' } });
    if (!plant2) {
        await prisma.plant.create({ data: {
            clientId: client.id, name: 'Usina Croa dos Cocos II', provider: 'manual', installedPowerKw: 27,
            city: 'Croa dos Cocos', state: 'CE', timezone: 'America/Fortaleza', validationStatus: 'approved',
            providerMetadata: { note: 'Inversor sem integração — cadastrada apenas para controle', installedPowerKwp: 27 },
        } });
    }

    const units = [
        { name: 'Croa dos Cocos — UC geradora', clientNumber: '5764703', installationNumber: '66256221', isGenerator: true, city: 'Croa dos Cocos' },
        { name: 'Casa Fortaleza (Grupo B)', clientNumber: '9007559', installationNumber: '60233841', isGenerator: false, city: 'Fortaleza' },
    ];
    for (const u of units) {
        const existing = await prisma.consumerUnit.findFirst({ where: { clientId: client.id, name: u.name } });
        if (existing) {
            if (!existing.clientNumber) await prisma.consumerUnit.update({ where: { id: existing.id }, data: { clientNumber: u.clientNumber, installationNumber: u.installationNumber } });
            continue;
        }
        await prisma.consumerUnit.create({ data: {
            ...u, isConsumer: true, clientId: client.id, plantId: plant.id, distributor: 'Enel CE', state: 'CE',
            accountHolder: 'Deda Studart', validationStatus: 'approved', status: 'active',
        } });
    }
    console.log('✅ Showcase: admin + Deda Studart (Croa dos Cocos) prontos');
}
