import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { withHandle } from '@/app/api/api-utils';
import { AuthMiddleware } from '@/backend/auth/middleware/auth.middleware';
import { uploadObject } from '@/lib/object-storage';
import { analyzeBillPdf, stringOrNull } from '@/backend/economia/bill-pdf-analysis';
import { eventBus, EventType } from '@/backend/shared/event-bus';

function cleanJsonText(text: string): string {
    let clean = text.trim();
    if (clean.startsWith('```json')) clean = clean.slice(7);
    if (clean.startsWith('```')) clean = clean.slice(3);
    if (clean.endsWith('```')) clean = clean.slice(0, -3);
    return clean.trim();
}

const uploadClientBill = async (request: NextRequest) => {
    const userContext = await AuthMiddleware.requireAuth(request);

    if (!userContext.clientId) {
        return NextResponse.json(
            { success: false, message: 'Cliente nao identificado.' },
            { status: 403 },
        );
    }

    const clientId = userContext.clientId;
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const consumerUnitId = stringOrNull(formData.get('consumerUnitId'));

    if (!file) {
        return NextResponse.json({ success: false, message: 'Nenhum arquivo enviado.' }, { status: 400 });
    }

    if (!consumerUnitId) {
        return NextResponse.json({ success: false, message: 'Selecione uma unidade consumidora.' }, { status: 400 });
    }

    const consumerUnit = await prisma.consumerUnit.findFirst({
        where: { id: consumerUnitId, clientId, deletedAt: null },
        include: { plant: true },
    });

    if (!consumerUnit) {
        return NextResponse.json({ success: false, message: 'Unidade consumidora nao encontrada.' }, { status: 404 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const mimeType = file.type || 'application/pdf';

    // Run analyzer
    const { referenceMonth, referenceYear, competenceDate, fields } = await analyzeBillPdf({
        buffer,
        mimeType,
        fallback: consumerUnit,
    });

    const duplicateMessage = `Já existe uma conta para esta unidade consumidora na competência ${String(referenceMonth).padStart(2, '0')}/${referenceYear}. Consulte o histórico; o registro existente não foi alterado.`;
    const existingBill = await prisma.energyBill.findUnique({
        where: {
            consumerUnitId_referenceMonth_referenceYear: {
                consumerUnitId,
                referenceMonth,
                referenceYear,
            },
        },
        select: { id: true },
    });

    if (existingBill) {
        return NextResponse.json(
            { success: false, message: duplicateMessage },
            { status: 409 },
        );
    }

    // Store the file only after the duplicate check, avoiding orphaned uploads.
    const fileKey = [
        'energy-bills',
        clientId,
        consumerUnitId,
        `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.-]/g, '_')}`,
    ].join('/');

    const uploaded = await uploadObject({
        key: fileKey,
        body: buffer,
        contentType: mimeType,
    });

    const billData = {
        clientId,
        plantId: consumerUnit.plantId,
        consumerUnitId,
        competenceDate,
        referenceMonth,
        referenceYear,
        billFileUrl: uploaded.url,
        rawBillFileKey: uploaded.key,
        rawBillFileSize: buffer.byteLength,
        ...fields,
        status: 'draft',
    };

    let bill;
    try {
        bill = await prisma.energyBill.create({ data: billData });
    } catch (error) {
        // A concurrent request may win after the pre-check.
        if (
            typeof error === 'object' &&
            error !== null &&
            'code' in error &&
            error.code === 'P2002'
        ) {
            return NextResponse.json(
                { success: false, message: duplicateMessage },
                { status: 409 },
            );
        }
        throw error;
    }

    // Emit upload event
    eventBus.emit(EventType.BILL_UPLOADED, {
        billId: bill.id,
        clientId,
        consumerUnitId,
    });

    return NextResponse.json({
        success: true,
        message: 'Fatura enviada com sucesso',
        data: { id: bill.id, status: bill.status },
    });
};

export const POST = withHandle(uploadClientBill);
