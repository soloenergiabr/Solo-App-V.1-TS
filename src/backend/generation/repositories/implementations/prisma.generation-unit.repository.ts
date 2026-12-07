import { Prisma, PrismaClient } from "@/app/generated/prisma";
import { GenerationUnitModel, GenerationUnitType } from "../../models/generation-unit.model";
import { GenerationUnitQuery, GenerationUnitRepository } from "../generation-unit.repository";

// Unapproved client-proposed manual readings (source = 'manual_pending') must
// not appear in active generation aggregates until Solo validates them.
// Must explicitly include null sources since Prisma's `not` filter excludes them
// (e.g., source = null yields NULL not TRUE with `NOT (source = 'manual_pending')`).
const EXCLUDE_PENDING = {
    OR: [
        { source: null },
        { source: { not: 'manual_pending' as const } },
    ],
};

export class PrismaGenerationUnitRepository implements GenerationUnitRepository {
    constructor(private prisma: PrismaClient) { }

    async create(generationUnit: GenerationUnitModel): Promise<void> {
        await this.prisma.generationUnit.create({
            data: {
                id: generationUnit.id,
                power: generationUnit.power,
                energy: generationUnit.energy,
                generationUnitType: generationUnit.generationUnitType,
                inverterId: generationUnit.inverterId,
                timestamp: generationUnit.timestamp,
                source: generationUnit.source,
                providerRecordId: generationUnit.providerRecordId,
                rawPayload: generationUnit.rawPayload as any,
            },
        });
    }

    async createManyIgnoringDuplicates(generationUnits: GenerationUnitModel[]): Promise<number> {
        if (generationUnits.length === 0) return 0;
        const result = await this.prisma.generationUnit.createMany({
            data: generationUnits.map(unit => ({
                id: unit.id,
                power: unit.power,
                energy: unit.energy,
                generationUnitType: unit.generationUnitType,
                inverterId: unit.inverterId,
                timestamp: unit.timestamp,
                source: unit.source,
                providerRecordId: unit.providerRecordId,
            })),
            skipDuplicates: true,
        });
        return result.count;
    }

    async findByInverterId(inverterId: string): Promise<GenerationUnitModel[]> {
        const generationUnits = await this.prisma.generationUnit.findMany({
            where: {
                inverterId,
                deletedAt: null,
                ...EXCLUDE_PENDING,
            },
            orderBy: {
                timestamp: 'desc',
            },
        });

        return generationUnits.map(unit => this.toModel(unit));
    }

    async findByInverterIds(inverterIds: string[], options?: GenerationUnitQuery): Promise<GenerationUnitModel[]> {
        const where: any = {
            inverterId: { in: inverterIds },
            deletedAt: null,
            ...EXCLUDE_PENDING,
        };

        if (options?.generationUnitType) {
            where.generationUnitType = options.generationUnitType;
        }

        if (options?.startDate || options?.endDate) {
            where.timestamp = {};
            if (options.startDate) where.timestamp.gte = options.startDate;
            if (options.endDate) where.timestamp.lte = options.endDate;
        }

        const generationUnits = await this.prisma.generationUnit.findMany({
            where,
            orderBy: {
                timestamp: 'asc',
            },
        });

        return generationUnits.map(unit => this.toModel(unit));
    }

    async update(generationUnit: GenerationUnitModel): Promise<void> {
        const existingUnit = await this.prisma.generationUnit.findFirst({
            where: {
                id: generationUnit.id,
                deletedAt: null,
            },
        });

        if (!existingUnit) {
            throw new Error("Generation unit not found");
        }

        await this.prisma.generationUnit.update({
            where: {
                id: generationUnit.id,
            },
            data: {
                power: generationUnit.power,
                energy: generationUnit.energy,
                generationUnitType: generationUnit.generationUnitType,
                timestamp: generationUnit.timestamp,
                source: generationUnit.source,
                providerRecordId: generationUnit.providerRecordId,
                rawPayload: generationUnit.rawPayload as any,
                updatedAt: new Date(),
            },
        });
    }

    async deleteAll(): Promise<void> {
        // Soft delete all generation units
        await this.prisma.generationUnit.updateMany({
            where: {
                deletedAt: null,
            },
            data: {
                deletedAt: new Date(),
            },
        });
    }

    async findByInverterIdAndType(
        inverterId: string,
        type: GenerationUnitType
    ): Promise<GenerationUnitModel[]> {
        const generationUnits = await this.prisma.generationUnit.findMany({
            where: {
                inverterId,
                generationUnitType: type,
                deletedAt: null,
                ...EXCLUDE_PENDING,
            },
            orderBy: {
                timestamp: 'desc',
            },
        });

        return generationUnits.map(unit => this.toModel(unit));
    }

    async findByInverterIdAndDateRange(
        inverterId: string,
        startDate: Date,
        endDate: Date
    ): Promise<GenerationUnitModel[]> {
        const generationUnits = await this.prisma.generationUnit.findMany({
            where: {
                inverterId,
                timestamp: {
                    gte: startDate,
                    lte: endDate,
                },
                deletedAt: null,
                ...EXCLUDE_PENDING,
            },
            orderBy: {
                timestamp: 'desc',
            },
        });

        return generationUnits.map(unit => this.toModel(unit));
    }

    async delete(id: string): Promise<void> {
        const existingUnit = await this.prisma.generationUnit.findFirst({
            where: {
                id,
                deletedAt: null,
            },
        });

        if (!existingUnit) {
            throw new Error("Generation unit not found");
        }

        // Soft delete
        await this.prisma.generationUnit.update({
            where: {
                id,
            },
            data: {
                deletedAt: new Date(),
            },
        });
    }

    async findLatestByInverterId(inverterId: string): Promise<GenerationUnitModel | null> {
        const latestUnit = await this.prisma.generationUnit.findFirst({
            where: {
                inverterId,
                deletedAt: null,
                ...EXCLUDE_PENDING,
            },
            orderBy: {
                timestamp: 'desc',
            },
        });

        if (!latestUnit) {
            return null;
        }

        return new GenerationUnitModel({
            id: latestUnit.id,
            power: latestUnit.power,
            energy: latestUnit.energy,
            generationUnitType: latestUnit.generationUnitType as GenerationUnitType,
            inverterId: latestUnit.inverterId,
            timestamp: latestUnit.timestamp,
            source: latestUnit.source || undefined,
            providerRecordId: latestUnit.providerRecordId || undefined,
            rawPayload: latestUnit.rawPayload,
        });
    }

    private toModel(unit: Prisma.GenerationUnitGetPayload<{}>): GenerationUnitModel {
        return new GenerationUnitModel({
            id: unit.id,
            power: unit.power,
            energy: unit.energy,
            generationUnitType: unit.generationUnitType as GenerationUnitType,
            inverterId: unit.inverterId,
            timestamp: unit.timestamp,
            source: unit.source || undefined,
            providerRecordId: unit.providerRecordId || undefined,
            rawPayload: unit.rawPayload,
        });
    }
}
