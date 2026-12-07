'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { Moon, Sun, Zap } from 'lucide-react';
import { formatKw, formatKwh } from '@/frontend/telemetry-kit';
import { cn } from '@/lib/utils';

export interface EnergyHomeSceneProps {
    /** Potência medida pelo inversor agora (kW). */
    powerKw: number;
    /** Energia gerada hoje (kWh). */
    todayKwh?: number;
    /** Referência para a intensidade da animação (pico do dia ou potência instalada, kW). */
    referenceKw?: number;
    /** Horário da última leitura (ISO). */
    lastUpdated?: string;
    /** Para testes/preview: força dia ou noite. */
    forceDaytime?: boolean;
}

// Geometria da cena (viewBox 800 x 320).
const ROOF_A = { x: 318, y: 172 }; // beiral esquerdo
const ROOF_B = { x: 446, y: 96 }; // cumeeira
const PANEL_DEPTH = 22;

function lerp(a: { x: number; y: number }, b: { x: number; y: number }, t: number) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Três módulos fotovoltaicos assentados na água esquerda do telhado. */
function panelPolygons() {
    const dx = ROOF_B.x - ROOF_A.x;
    const dy = ROOF_B.y - ROOF_A.y;
    const len = Math.hypot(dx, dy);
    const n = { x: (dy / len) * PANEL_DEPTH, y: (-dx / len) * PANEL_DEPTH }; // normal para fora do telhado
    const slots: Array<[number, number]> = [[0.1, 0.36], [0.39, 0.65], [0.68, 0.94]];
    return slots.map(([t0, t1]) => {
        const p0 = lerp(ROOF_A, ROOF_B, t0);
        const p1 = lerp(ROOF_A, ROOF_B, t1);
        // painel = faixa paralela ao telhado, levemente elevada
        const lift = { x: -n.x * 0.35, y: -n.y * 0.35 };
        const quad = [
            { x: p0.x + lift.x, y: p0.y + lift.y },
            { x: p1.x + lift.x, y: p1.y + lift.y },
            { x: p1.x + lift.x - n.x, y: p1.y + lift.y - n.y },
            { x: p0.x + lift.x - n.x, y: p0.y + lift.y - n.y },
        ];
        return quad.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    });
}

const PATHS = {
    // luz do sol até os painéis
    sunToPanels: 'M 150 92 C 230 92, 300 104, 372 132',
    // painéis -> inversor (cabo descendo pela parede)
    panelsToInverter: 'M 336 166 C 318 178, 306 190, 306 206',
    // inversor -> interior da casa (janela iluminada)
    inverterToHouse: 'M 324 232 C 360 232, 390 226, 424 222',
    // inversor -> rede (enterrado até o poste)
    inverterToGrid: 'M 306 258 L 306 300 L 700 300 L 700 150',
};

function useReducedMotion() {
    const [reduced, setReduced] = useState(false);
    useEffect(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return;
        const media = window.matchMedia('(prefers-reduced-motion: reduce)');
        setReduced(media.matches);
        const onChange = () => setReduced(media.matches);
        media.addEventListener?.('change', onChange);
        return () => media.removeEventListener?.('change', onChange);
    }, []);
    return reduced;
}

function formatReadingTime(value?: string) {
    if (!value) return null;
    return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

function Particles({ path, count, duration, color, radius = 3.2, filter }: { path: string; count: number; duration: number; color: string; radius?: number; filter?: string }) {
    return (
        <g>
            {Array.from({ length: count }, (_, i) => (
                <circle key={i} r={radius} fill={color} filter={filter} opacity={0}>
                    <animateMotion
                        dur={`${duration}s`}
                        repeatCount="indefinite"
                        begin={`${((duration / count) * i).toFixed(2)}s`}
                        path={path}
                        rotate="auto"
                    />
                    <animate
                        attributeName="opacity"
                        values="0;1;1;0"
                        keyTimes="0;0.12;0.85;1"
                        dur={`${duration}s`}
                        repeatCount="indefinite"
                        begin={`${((duration / count) * i).toFixed(2)}s`}
                    />
                </circle>
            ))}
        </g>
    );
}

/**
 * Cena animada "casa com energia": sol → painéis → inversor → casa / rede.
 * A potência é a medida do inversor; a divisão casa/rede é ilustrativa (não medida).
 * Velocidade e quantidade de partículas acompanham a potência relativa ao pico.
 */
export function EnergyHomeScene({ powerKw, todayKwh, referenceKw, lastUpdated, forceDaytime }: EnergyHomeSceneProps) {
    const uid = useId().replace(/:/g, '');
    const reducedMotion = useReducedMotion();
    const [hour, setHour] = useState<number | null>(null);
    useEffect(() => setHour(new Date().getHours()), []);

    const isDaytime = forceDaytime ?? (hour == null ? true : hour >= 6 && hour < 18);
    const generating = powerKw > 0.005;
    const reference = Math.max(referenceKw ?? 0, powerKw, 0.1);
    const ratio = generating ? Math.min(1, Math.max(0.08, powerKw / reference)) : 0;
    const duration = 4.2 - 2.8 * ratio; // mais potência = fluxo mais rápido
    const count = Math.round(2 + 4 * ratio);
    const panels = useMemo(panelPolygons, []);
    const reading = formatReadingTime(lastUpdated);
    const animate = generating && !reducedMotion;

    const status = generating
        ? { label: 'Gerando agora', tone: 'text-primary', icon: <Zap className="size-3.5" aria-hidden="true" /> }
        : isDaytime
            ? { label: 'Sem geração neste momento', tone: 'text-muted-foreground', icon: <Sun className="size-3.5" aria-hidden="true" /> }
            : { label: 'Noite — painéis em repouso', tone: 'text-muted-foreground', icon: <Moon className="size-3.5" aria-hidden="true" /> };

    return (
        <section
            className="energy-scene relative overflow-hidden rounded-2xl border border-border/80 bg-card shadow-surface"
            data-state={generating ? 'generating' : isDaytime ? 'idle' : 'night'}
            style={{
                backgroundImage: isDaytime
                    ? `radial-gradient(120% 90% at 12% 0%, color-mix(in srgb, var(--energy) ${Math.round(6 + 16 * ratio)}%, transparent), transparent 70%)`
                    : 'linear-gradient(to bottom, color-mix(in srgb, hsl(230 45% 22%) 70%, transparent), transparent 75%)',
            }}
            data-testid="energy-home-scene"
            aria-labelledby={`${uid}-title`}
            aria-describedby={`${uid}-note`}
        >
            <div className="relative z-10 flex flex-wrap items-start justify-between gap-3 px-4 pt-4 sm:px-5 sm:pt-5">
                <div>
                    <h2 id={`${uid}-title`} className="font-display text-base font-semibold text-foreground">
                        Sua casa com energia solar
                    </h2>
                    <p className={cn('mt-1 inline-flex items-center gap-1.5 text-xs font-medium', status.tone)}>
                        {status.icon}
                        {status.label}
                    </p>
                </div>
                <div className="text-right">
                    <p className="font-display text-3xl font-semibold tabular-nums leading-none text-foreground sm:text-4xl" data-testid="scene-power">
                        {formatKw(Math.max(0, powerKw))}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                        {todayKwh != null && todayKwh > 0 ? <>Hoje: <span className="font-semibold text-foreground">{formatKwh(todayKwh)}</span></> : 'potência do inversor'}
                        {reading && <> · leitura às <time>{reading}</time></>}
                    </p>
                </div>
            </div>

            <svg
                viewBox="0 24 800 300"
                className="relative block h-auto w-full"
                role="img"
                aria-label={generating
                    ? `Animação: energia saindo dos painéis a ${formatKw(powerKw)} para a casa e a rede`
                    : 'Animação: sistema solar sem geração no momento'}
            >
                <defs>
                    <radialGradient id={`${uid}-sun`} cx="0.5" cy="0.5" r="0.5">
                        <stop offset="0%" stopColor="#FFD27A" />
                        <stop offset="60%" stopColor="#FF8A3D" />
                        <stop offset="100%" stopColor="var(--energy)" />
                    </radialGradient>
                    <linearGradient id={`${uid}-panel`} x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="hsl(214 45% 30%)" />
                        <stop offset="100%" stopColor="hsl(222 50% 16%)" />
                    </linearGradient>
                    <linearGradient id={`${uid}-shine`} x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#fff" stopOpacity={0} />
                        <stop offset="50%" stopColor="#fff" stopOpacity={0.55} />
                        <stop offset="100%" stopColor="#fff" stopOpacity={0} />
                    </linearGradient>
                    <filter id={`${uid}-glow`} x="-50%" y="-50%" width="200%" height="200%">
                        <feGaussianBlur stdDeviation="3" result="blur" />
                        <feMerge>
                            <feMergeNode in="blur" />
                            <feMergeNode in="SourceGraphic" />
                        </feMerge>
                    </filter>
                    <clipPath id={`${uid}-panels-clip`}>
                        {panels.map((points, i) => <polygon key={i} points={points} />)}
                    </clipPath>
                </defs>


                {/* sol ou lua */}
                {isDaytime ? (
                    <g className={cn('energy-scene-sun', animate && 'is-animated')} style={{ opacity: 0.45 + 0.55 * Math.max(ratio, generating ? 0.2 : 0) }}>
                        <circle cx="120" cy="86" r="58" fill="var(--energy)" opacity={0.08 + 0.12 * ratio} className="energy-scene-halo" />
                        <g className="energy-scene-rays" stroke="#FFB15C" strokeWidth="3" strokeLinecap="round" opacity={0.75}>
                            {Array.from({ length: 12 }, (_, i) => {
                                const a = (i * Math.PI) / 6;
                                return <line key={i} x1={120 + Math.cos(a) * 40} y1={86 + Math.sin(a) * 40} x2={120 + Math.cos(a) * 50} y2={86 + Math.sin(a) * 50} />;
                            })}
                        </g>
                        <circle cx="120" cy="86" r="30" fill={`url(#${uid}-sun)`} filter={`url(#${uid}-glow)`} />
                    </g>
                ) : (
                    <g>
                        {[[60, 40], [210, 70], [300, 30], [520, 50], [610, 90], [740, 36], [420, 22]].map(([x, y], i) => (
                            <circle key={i} cx={x} cy={y} r={1.6} fill="#fff" className="energy-scene-star" style={{ animationDelay: `${i * 0.6}s` }} />
                        ))}
                        <circle cx="120" cy="80" r="24" fill="hsl(45 30% 88%)" opacity={0.9} />
                        <circle cx="131" cy="73" r="22" fill="var(--card)" opacity={0.92} />
                    </g>
                )}

                {/* raio de luz até os painéis */}
                {generating && (
                    <path d={PATHS.sunToPanels} fill="none" stroke="#FFB15C" strokeWidth="2" strokeDasharray="2 10" strokeLinecap="round" opacity={0.6} className={cn(animate && 'energy-scene-dash')} />
                )}

                {/* chão */}
                <line x1="0" y1="290" x2="800" y2="290" stroke="var(--border)" strokeWidth="2" />
                <path d={PATHS.inverterToGrid} fill="none" stroke="var(--border)" strokeWidth="3" strokeDasharray="1 0" opacity={0.7} />

                {/* casa */}
                <g>
                    <rect x="330" y="168" width="232" height="122" rx="4" fill="var(--muted)" fillOpacity={0.35} stroke="var(--border)" strokeWidth="2" />
                    <polygon points="306,176 446,92 586,176" fill="var(--muted)" stroke="var(--border)" strokeWidth="2" strokeLinejoin="round" />
                    {/* janelas acendem com a geração */}
                    {[[372, 200], [474, 200]].map(([x, y], i) => (
                        <g key={i}>
                            <rect x={x} y={y} width="54" height="40" rx="3" fill="var(--background)" stroke="var(--border)" strokeWidth="2" />
                            <rect x={x + 2} y={y + 2} width="50" height="36" rx="2" fill="#FFC36B" opacity={generating ? 0.25 + 0.6 * ratio : isDaytime ? 0.06 : 0.32} className={cn(animate && 'energy-scene-window')} />
                            <line x1={x + 27} y1={y} x2={x + 27} y2={y + 40} stroke="var(--border)" strokeWidth="2" />
                        </g>
                    ))}
                    <rect x="432" y="242" width="30" height="48" rx="2" fill="var(--background)" stroke="var(--border)" strokeWidth="2" />
                </g>

                {/* painéis */}
                <g>
                    {panels.map((points, i) => (
                        <polygon key={i} points={points} fill={`url(#${uid}-panel)`} stroke="hsl(214 40% 55%)" strokeWidth="1.2" />
                    ))}
                    {generating && (
                        <g clipPath={`url(#${uid}-panels-clip)`}>
                            <rect x="300" y="80" width="40" height="110" fill={`url(#${uid}-shine)`} className={cn(animate && 'energy-scene-shine')} opacity={0.35 + 0.5 * ratio} />
                        </g>
                    )}
                </g>

                {/* cabos */}
                <path d={PATHS.panelsToInverter} fill="none" stroke="var(--border)" strokeWidth="3" strokeLinecap="round" />
                <path d={PATHS.inverterToHouse} fill="none" stroke="var(--border)" strokeWidth="3" strokeLinecap="round" />

                {/* inversor */}
                <g>
                    <rect x="288" y="206" width="36" height="52" rx="5" fill="var(--card)" stroke={generating ? 'var(--energy)' : 'var(--border)'} strokeWidth="2" />
                    <rect x="295" y="214" width="22" height="12" rx="2" fill="var(--muted)" />
                    <circle cx="306" cy="242" r="3.5" fill={generating ? '#3DDC84' : 'var(--muted-foreground)'} className={cn(animate && 'energy-scene-led')} />
                </g>

                {/* poste da rede */}
                <g stroke="var(--muted-foreground)" strokeWidth="3" strokeLinecap="round" opacity={0.8}>
                    <line x1="700" y1="290" x2="700" y2="128" />
                    <line x1="676" y1="140" x2="724" y2="140" />
                    <line x1="684" y1="156" x2="716" y2="156" />
                </g>
                <path d="M 724 140 Q 762 160 800 150" fill="none" stroke="var(--muted-foreground)" strokeWidth="1.5" opacity={0.6} />

                {/* fluxo de energia */}
                {animate && (
                    <g>
                        <Particles path={PATHS.sunToPanels} count={count} duration={duration * 0.9} color="#FFD27A" radius={2.6} filter={`url(#${uid}-glow)`} />
                        <Particles path={PATHS.panelsToInverter} count={Math.max(2, count - 2)} duration={duration * 0.45} color="var(--energy)" filter={`url(#${uid}-glow)`} />
                        <Particles path={PATHS.inverterToHouse} count={Math.max(2, count - 1)} duration={duration * 0.6} color="var(--energy)" filter={`url(#${uid}-glow)`} />
                        <Particles path={PATHS.inverterToGrid} count={count} duration={duration * 1.8} color="var(--energy)" radius={2.8} filter={`url(#${uid}-glow)`} />
                    </g>
                )}

                {/* rótulos */}
                <g fontSize="12" fill="var(--muted-foreground)" fontFamily="inherit">
                    <text x="280" y="236" textAnchor="end">Inversor</text>
                    <text x="446" y="318" textAnchor="middle">Casa</text>
                    <text x="700" y="318" textAnchor="middle">Rede</text>
                </g>
            </svg>

            <p id={`${uid}-note`} className="border-t border-border/60 px-4 py-2.5 text-[11px] leading-relaxed text-muted-foreground sm:px-5">
                A potência vem do inversor. A divisão entre casa e rede é ilustrativa: o app ainda não mede consumo e injeção separadamente.
            </p>
        </section>
    );
}
