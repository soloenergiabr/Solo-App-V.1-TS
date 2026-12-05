'use client';

import { withAuth } from '@/frontend/auth/contexts/auth-context';
import { PlantsListScreen } from '@/frontend/plants/plants-list-screen';

function PlantsPage() {
    return <PlantsListScreen />;
}

export default withAuth(PlantsPage);
