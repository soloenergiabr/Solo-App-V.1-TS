"use client"

import { Sidebar, SidebarItem, SidebarSection } from "@/components/ui/sidebar"
import { useAuthContext } from "@/frontend/auth/contexts/auth-context"
import { useIsMobile } from "@/hooks/use-mobile"
import { ClipboardCheck, Coins, DollarSign, FileCheck, Gauge, Gift, HelpCircleIcon, Home, Percent, Ticket, Users, Zap, Receipt, ShieldCheck, SlidersHorizontal, UserCog, UserPlus, UserRound } from "lucide-react"
import { useTheme } from "next-themes"
import { useAdminApprovals } from "@/frontend/admin/hooks/use-admin-approvals"

// Admin: o dia a dia (clientes e pendencias) em cima; integracoes e clube depois.
const buildAdminSections = (pendingCount: number): SidebarSection[] => [
    {
        title: 'Principal',
        items: [
            { label: 'Dashboard', mobileLabel: 'Início', href: '/dashboard', icon: <Home className="size-4" /> },
            { label: 'Clientes', mobileLabel: 'Clientes', href: '/clients', icon: <Users className="size-4" /> },
        ],
    },
    {
        title: 'Pendências',
        items: [
            {
                label: pendingCount > 0 ? `Aprovações (${pendingCount})` : 'Aprovações',
                mobileLabel: 'Aprovações',
                href: '/admin/approvals',
                icon: <ClipboardCheck className="size-4" />,
            },
            { label: 'Validação de faturas', mobileLabel: 'Validar faturas', href: '/admin/bills/validation', icon: <FileCheck className="size-4" /> },
        ],
    },
    {
        title: 'Integrações',
        items: [
            { label: 'Busca de faturas (Faturapi)', mobileLabel: 'Faturapi', href: '/admin/faturapi', icon: <Receipt className="size-4" /> },
        ],
    },
    {
        title: 'Clube e suporte',
        items: [
            { label: 'Ofertas do clube', mobileLabel: 'Ofertas', href: '/offers', icon: <Gift className="size-4" /> },
            { label: 'Indicações', mobileLabel: 'Indicações', href: '/admin/indications', icon: <UserPlus className="size-4" /> },
            { label: 'Regras do clube', mobileLabel: 'Regras', href: '/admin/club-settings', icon: <SlidersHorizontal className="size-4" /> },
            { label: 'FAQ', mobileLabel: 'FAQ', href: '/faqs', icon: <HelpCircleIcon className="size-4" /> },
        ],
    },
    {
        title: 'Configurações',
        items: [
            { label: 'Equipe e permissões', mobileLabel: 'Equipe', href: '/admin/team', icon: <ShieldCheck className="size-4" /> },
            { label: 'Minha conta', mobileLabel: 'Conta', href: '/admin/account', icon: <UserCog className="size-4" /> },
        ],
    },
]

const vendedorSections: SidebarSection[] = [
    {
        title: 'Controle',
        items: [
            { label: 'Controle', mobileLabel: 'Controle', href: '/controle', icon: <Gauge className="size-4" /> },
        ],
    },
    {
        title: 'Energia',
        items: [
            { label: 'Geração', href: '/dashboard', icon: <Home className="size-4" /> },
            { label: 'Minhas Usinas', href: '/plants', icon: <Zap className="size-4" /> },
        ],
    },
    {
        title: 'Consumo',
        items: [
            { label: 'Contas', href: '/consumo?tab=economia', icon: <DollarSign className="size-4" /> },
            { label: 'Rateio', href: '/consumo?tab=rateio', icon: <Percent className="size-4" /> },
            { label: 'Histórico', href: '/consumo?tab=historico', icon: <Gauge className="size-4" /> },
        ],
    },
    {
        title: 'Solo Club',
        items: [
            { label: 'Clube Solo', href: '/club', icon: <Gift className="size-4" /> },
            { label: 'Meus Vouchers', href: '/vouchers', icon: <Ticket className="size-4" /> },
            { label: 'Solo Coins', href: '/solo-coins', icon: <Coins className="size-4" /> },
        ],
    },
    {
        title: 'Conta e suporte',
        items: [
            { label: 'Meu Perfil', href: '/profile', icon: <UserRound className="size-4" /> },
            { label: 'Suporte', href: '/support', icon: <HelpCircleIcon className="size-4" /> },
        ],
    },
]

const vendedorMobileItems: SidebarItem[] = [
    { label: 'Controle', mobileLabel: 'Controle', href: '/controle', icon: <Gauge className="size-4" /> },
    { label: 'Energia', mobileLabel: 'Energia', href: '/energia', icon: <Zap className="size-4" /> },
    { label: 'Consumo', mobileLabel: 'Consumo', href: '/consumo', icon: <DollarSign className="size-4" /> },
    { label: 'Solo Club', mobileLabel: 'Clube', href: '/solo-club', icon: <Gift className="size-4" /> },
    { label: 'Perfil', mobileLabel: 'Perfil', href: '/profile', icon: <UserRound className="size-4" /> },
    { label: 'Suporte', mobileLabel: 'Ajuda', href: '/support', icon: <HelpCircleIcon className="size-4" /> },
]

export function AppSidebar() {
    const { user, logout } = useAuthContext();
    const isMobile = useIsMobile();
    const { resolvedTheme } = useTheme();

    const { data: pendingCount = 0 } = useAdminApprovals({
        select: (items) => items.length,
        enabled: user?.roles.includes('master') ?? false,
    });

    const isMaster = user?.roles.includes("master");
    const role = isMaster ? 'admin' : 'vendedor';

    const adminSections = buildAdminSections(pendingCount);

    const sectionsMapper = {
        admin: adminSections,
        vendedor: vendedorSections,
    }

    const sections = sectionsMapper[role as keyof typeof sectionsMapper] || vendedorSections;
    const items = role === 'vendedor' ? vendedorMobileItems : undefined;

    // App is dark-first; brand wordmark reads on dark surfaces.
    const logoSrc = resolvedTheme === 'light' ? '/logo-black-text.png' : '/brand/wordmark-light-orange.png';

    return (
        <Sidebar
            sections={sections}
            items={items}
            type={isMobile ? 'footer' : 'sidebar'}
            user={{ name: user?.name || 'User', role: role === 'admin' ? 'Admin' : 'Vendedor' }}
            onLogout={logout}
            logoSrc={logoSrc}
            variant={isMaster ? 'admin' : 'default'}
            collapsibleSections={!isMaster}
        />
    )
}
