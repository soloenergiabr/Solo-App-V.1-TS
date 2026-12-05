'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Coins, Gift, Ticket } from 'lucide-react';

const links = [
    { href: '/club', label: 'Clube Solo', icon: Gift },
    { href: '/vouchers', label: 'Meus Vouchers', icon: Ticket },
    { href: '/solo-coins', label: 'Solo Coins', icon: Coins },
];

export function ClubSectionNav() {
    const pathname = usePathname();

    return (
        <nav aria-label="Navegação do Solo Club" className="flex flex-wrap gap-2 rounded-xl border bg-card p-2">
            {links.map(({ href, label, icon: Icon }) => {
                const active = pathname === href;
                return (
                    <Link
                        key={href}
                        href={href}
                        aria-current={active ? 'page' : undefined}
                        className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            active
                                ? 'bg-primary text-primary-foreground'
                                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                        }`}
                    >
                        <Icon className="size-4" aria-hidden="true" />
                        {label}
                    </Link>
                );
            })}
        </nav>
    );
}
