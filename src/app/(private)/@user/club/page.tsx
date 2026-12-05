import { PageLayout, PageHeader } from "@/components/ui/page-layout";
import { ClubDashboard } from "@/frontend/club/components";
import { ClubSectionNav } from "@/frontend/club/club-section-nav";

export default function ClubPage() {
    return (
        <PageLayout
            header={
                <PageHeader
                    title="Clube Solo"
                    subtitle="Indique amigos, ganhe Solo Coins e troque por prêmios exclusivos"
                />
            }
        >
            <div className="mb-4">
                <ClubSectionNav />
            </div>
            <ClubDashboard />
        </PageLayout>
    );
}