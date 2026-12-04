'use client';

import { BillValidationQueue } from '@/frontend/admin/components/bill-validation-queue';
import { PageHeader, PageLayout } from '@/components/ui/page-layout';
import { withAuth } from '@/frontend/auth/contexts/auth-context';

function BillsValidationPage() {
    return (
        <PageLayout
            header={
                <PageHeader
                    title="Validação de Faturas"
                    subtitle="Revise documentos e registros de geração enviados pela base."
                />
            }
        >
            <BillValidationQueue />
        </PageLayout>
    );
}

export default withAuth(BillsValidationPage, ['master']);
