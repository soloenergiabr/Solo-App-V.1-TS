import { PageLayout, PageHeader } from "@/components/ui/page-layout";
import { SoloCoinsDashboard } from "@/frontend/club/components";
import { ClubSectionNav } from "@/frontend/club/club-section-nav";

export default function SoloCoinsPage() {
    return (
        <PageLayout
            header={
                <PageHeader
                    title="Solo Coins"
                    subtitle="Gerencie seu saldo, indicações e transações"
                />
            }
        >
            <div className="mb-4">
                <ClubSectionNav />
            </div>
            <SoloCoinsDashboard />
        </PageLayout>
    );
}
