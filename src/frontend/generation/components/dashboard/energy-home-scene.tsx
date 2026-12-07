'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { Moon, Sun, WifiOff, Zap } from 'lucide-react';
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
    /**
     * Parte da geração usada direto na casa (0–1), do balanço da última fatura.
     * Sem ela, casa e rede aparecem sem valor (o app não mede consumo em tempo real).
     */
    selfConsumptionShare?: number | null;
    /** Inversor sem comunicar com o portal desde esta data (ISO): a cena fica parada. */
    offlineSince?: string | null;
    /** Para testes/preview: força dia ou noite. */
    forceDaytime?: boolean;
}

// ───────────────────────────────────────────────────────── projeção isométrica
// Casa: x 0..W (largura), y 0..D (profundidade), z 0..H (altura). Paredes de trás em x=0 e y=0;
// as da frente são "cortadas" para mostrar os cômodos, como num corte arquitetônico.
const S = 17;
const OX = 330;
const OY = 214;
const COS = 0.866;
const W = 12;
const D = 8;
const H = 8;
const FLOOR2 = 4;
const RIDGE = H + 3.2;

type P3 = [number, number, number];

function iso([x, y, z]: P3): [number, number] {
    return [OX + (x - y) * COS * S, OY + (x + y) * 0.5 * S - z * S];
}

function poly(points: P3[]): string {
    return points.map((p) => iso(p).map((v) => v.toFixed(1)).join(',')).join(' ');
}

function path(points: P3[]): string {
    return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${iso(p).map((v) => v.toFixed(1)).join(' ')}`).join(' ');
}

/** Caixa isométrica (3 faces visíveis: topo, frente-esquerda (y=y1), frente-direita (x=x1)). */
function Box({ x0, x1, y0, y1, z0, z1, top, left, right }: {
    x0: number; x1: number; y0: number; y1: number; z0: number; z1: number;
    top: string; left: string; right: string;
}) {
    return (
        <g>
            <polygon points={poly([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]])} fill={left} />
            <polygon points={poly([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]])} fill={right} />
            <polygon points={poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]])} fill={top} />
        </g>
    );
}

// Cabos (verde) — painéis → inversor → casa / rede.
const GRID_POLE_X = W + 3.5;
const CABLES = {
    panelsToInverter: path([[1.2, 7.4, H + 0.4], [0.15, 7.4, H], [0.15, 7.4, 1.8], [0.15, 6.9, 1.6], [0.6, 6.7, 1.4]]),
    inverterToHouse: path([[1.3, 6.2, 0.35], [4.5, 6.2, 0.35], [4.5, 0.15, 0.35], [6.5, 0.15, 0.35], [6.5, 0.15, FLOOR2 + 0.6], [8, 0.15, FLOOR2 + 0.6]]),
    inverterToGrid: path([[1.3, 6.8, 0.2], [1.3, D + 0.6, 0.05], [GRID_POLE_X, D + 0.6, 0.05], [GRID_POLE_X, D - 1, 0.05], [GRID_POLE_X, D - 1, 6.2]]),
};

// Pontos de ancoragem das chamadas (legendas com linha guia).
const ANCHORS = {
    solar: iso([4.5, 6.4, H + 1.6]),
    house: iso([8.5, 1.8, FLOOR2 + 2]),
    inverter: iso([0.9, 6.9, 0.2]),
    grid: iso([GRID_POLE_X, D - 1, 6.2]),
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

const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dateFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });

function Callout({ anchor, labelY, x, value, label, muted }: {
    anchor: [number, number]; labelY: number; x?: number; value: string; label: string; muted?: boolean;
}) {
    const lx = x ?? anchor[0];
    const above = labelY < anchor[1];
    return (
        <g className="hscene-callout">
            <path d={`M ${anchor[0].toFixed(1)} ${anchor[1].toFixed(1)} L ${lx} ${above ? labelY + 12 : labelY - 30}`} />
            <circle cx={anchor[0]} cy={anchor[1]} r={2.6} />
            <text x={lx} y={above ? labelY - 6 : labelY - 12} textAnchor="middle" className={cn('hscene-value', muted && 'is-muted')}>{value}</text>
            <text x={lx} y={above ? labelY + 8 : labelY + 2} textAnchor="middle" className="hscene-label">{label}</text>
        </g>
    );
}

export function EnergyHomeScene({
    powerKw,
    todayKwh,
    referenceKw,
    lastUpdated,
    selfConsumptionShare,
    offlineSince,
    forceDaytime,
}: EnergyHomeSceneProps) {
    const uid = useId().replace(/:/g, '');
    const reducedMotion = useReducedMotion();
    const [hour, setHour] = useState<number | null>(null);
    useEffect(() => setHour(new Date().getHours()), []);

    const offline = !!offlineSince;
    const power = offline ? 0 : Math.max(0, powerKw || 0);
    const isDaytime = forceDaytime ?? (hour == null ? true : hour >= 5 && hour < 18);
    const generating = !offline && power > 0.01;
    const ratio = generating ? Math.min(1, power / Math.max(referenceKw ?? 0, power, 0.5)) : 0;
    const animate = generating && !reducedMotion;
    // Fluxo mais rápido com mais potência.
    const flowSeconds = (1.9 - ratio * 1.3).toFixed(2);

    const share = selfConsumptionShare != null && Number.isFinite(selfConsumptionShare)
        ? Math.min(1, Math.max(0, selfConsumptionShare))
        : null;
    const houseKw = share != null ? power * share : null;
    const gridKw = share != null ? power * (1 - share) : null;

    const status = offline
        ? `Sem comunicação desde ${dateFmt.format(new Date(offlineSince!))}`
        : generating
            ? 'Gerando agora'
            : isDaytime ? 'Sem geração neste momento' : 'Noite — painéis em repouso';
    const StatusIcon = offline ? WifiOff : generating ? Zap : isDaytime ? Sun : Moon;
    const reading = lastUpdated ? timeFmt.format(new Date(lastUpdated)) : null;

    // Painéis: 2 fileiras × 4 módulos na água da frente do telhado (y de D/2 a D).
    const panels = useMemo(() => {
        const list: P3[][] = [];
        const slope = (y: number) => H - 0.3 + (RIDGE - H + 0.3) * (1 - (y - D / 2) / (D / 2 + 0.5));
        const rows: Array<[number, number]> = [[D / 2 + 0.5, D / 2 + 1.9], [D / 2 + 2.05, D / 2 + 3.45]];
        for (const [ya, yb] of rows) {
            for (let i = 0; i < 4; i++) {
                const xa = 1.2 + i * 2.45;
                const xb = xa + 2.25;
                list.push([[xa, ya, slope(ya) + 0.15], [xb, ya, slope(ya) + 0.15], [xb, yb, slope(yb) + 0.15], [xa, yb, slope(yb) + 0.15]]);
            }
        }
        return list;
    }, []);

    const windowGlow = offline ? 0.2 : isDaytime ? 0.25 + ratio * 0.4 : 0.85;
    const groundCenter = iso([W / 2, D / 2, 0]);

    return (
        <section
            className={cn(
                'relative overflow-hidden rounded-2xl border border-border/80 shadow-surface',
                isDaytime && !offline ? 'hscene-day' : 'hscene-night',
            )}
            data-testid="energy-home-scene"
            data-state={offline ? 'offline' : generating ? 'generating' : isDaytime ? 'idle' : 'night'}
            aria-label={`Sua casa com energia solar: ${status}${generating ? `, ${formatKw(power)}` : ''}`}
        >
            <div className="relative z-10 flex flex-wrap items-start justify-between gap-3 px-4 pt-4 sm:px-5 sm:pt-5">
                <div>
                    <p className="font-display text-base font-semibold text-foreground">Sua casa com energia solar</p>
                    <p className={cn('mt-0.5 flex items-center gap-1.5 text-xs font-medium', offline ? 'text-destructive' : generating ? 'text-success' : 'text-muted-foreground')}>
                        <StatusIcon className="size-3.5" aria-hidden="true" />
                        {status}
                    </p>
                </div>
                <div className="text-right">
                    <p className="font-display text-3xl font-semibold tabular-nums text-foreground" data-testid="scene-power">
                        {offline ? '—' : formatKw(power)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                        {todayKwh != null && !offline ? <>Hoje: <strong className="font-semibold text-foreground">{formatKwh(todayKwh)}</strong></> : 'potência do inversor'}
                        {reading && !offline ? ` · leitura às ${reading}` : ''}
                    </p>
                </div>
            </div>

            <svg viewBox="0 0 800 470" className="relative -mt-6 block h-auto w-full" role="img" aria-hidden="true">
                <defs>
                    <linearGradient id={`${uid}-glass`} x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#3B5B8F" />
                        <stop offset="55%" stopColor="#1E3358" />
                        <stop offset="100%" stopColor="#2C4774" />
                    </linearGradient>
                    <radialGradient id={`${uid}-ground`} cx="50%" cy="50%" r="50%">
                        <stop offset="0%" stopColor="#000" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="#000" stopOpacity="0" />
                    </radialGradient>
                    <filter id={`${uid}-glow`} x="-50%" y="-50%" width="200%" height="200%">
                        <feGaussianBlur stdDeviation="2.4" result="blur" />
                        <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
                    </filter>
                </defs>

                {/* sombra no chão */}
                <ellipse cx={groundCenter[0] + 40} cy={groundCenter[1] + 22} rx={270} ry={84} fill={`url(#${uid}-ground)`} />

                {/* laje do térreo */}
                <Box x0={-0.3} x1={W + 0.3} y0={-0.3} y1={D + 0.3} z0={-0.45} z1={0} top="#D9D4CC" left="#B9B2A7" right="#A69F94" />
                <polygon points={poly([[0, 0, 0.01], [W, 0, 0.01], [W, D, 0.01], [0, D, 0.01]])} fill="#C9A77E" opacity={0.85} />

                {/* paredes de trás (corte) */}
                <polygon points={poly([[0, 0, 0], [W, 0, 0], [W, 0, H], [0, 0, H]])} fill="#ECEEF1" />
                <polygon points={poly([[0, 0, 0], [0, D, 0], [0, D, H], [0, 0, H]])} fill="#DADDE2" />
                <polygon points={poly([[W, 0, 0], [W, 0.35, 0], [W, 0.35, H], [W, 0, H]])} fill="#C7CBD1" />
                <polygon points={poly([[0, D, 0], [0.35, D, 0], [0.35, D, H], [0, D, H]])} fill="#C7CBD1" />

                {/* janelas (acendem com a geração / à noite) */}
                {[[2.2, 4.4], [7.6, 10.2]].map(([a, b], i) => (
                    <g key={`wb${i}`}>
                        <polygon points={poly([[a, 0.02, 1.3], [b, 0.02, 1.3], [b, 0.02, 3.2], [a, 0.02, 3.2]])} fill="#F7C873" opacity={windowGlow} />
                        <polygon points={poly([[a, 0.02, FLOOR2 + 1.2], [b, 0.02, FLOOR2 + 1.2], [b, 0.02, FLOOR2 + 3.1], [a, 0.02, FLOOR2 + 3.1]])} fill="#F7C873" opacity={windowGlow} />
                    </g>
                ))}
                <polygon points={poly([[0.02, 2, FLOOR2 + 1.2], [0.02, 4.2, FLOOR2 + 1.2], [0.02, 4.2, FLOOR2 + 3.1], [0.02, 2, FLOOR2 + 3.1]])} fill="#F7C873" opacity={windowGlow * 0.8} />

                {/* térreo: sofá, mesa e TV */}
                <Box x0={6.3} x1={10.3} y0={0.3} y1={1.7} z0={0} z1={0.9} top="#8EA3B8" left="#6F859B" right="#5D7287" />
                <Box x0={6.3} x1={10.3} y0={0.3} y1={0.75} z0={0.9} z1={1.7} top="#8EA3B8" left="#7F94A9" right="#5D7287" />
                <Box x0={7.4} x1={9.2} y0={3} y1={4.2} z0={0} z1={0.55} top="#E7DCCB" left="#CDBFA9" right="#BBAC95" />
                <Box x0={0.05} x1={0.25} y0={2.2} y1={4.8} z0={1.4} z1={2.9} top="#2B2F36" left="#1F2329" right="#343941" />

                {/* laje do 1º andar (cortada) */}
                <Box x0={0} x1={W} y0={0} y1={D} z0={FLOOR2 - 0.35} z1={FLOOR2} top="#D7C2A2" left="#C9CDD3" right="#B7BCC3" />

                {/* 1º andar: cama e luminária */}
                <Box x0={7} x1={10.6} y0={0.3} y1={3.4} z0={FLOOR2} z1={FLOOR2 + 0.7} top="#F3F4F6" left="#C9D1DA" right="#B3BCC6" />
                <Box x0={7} x1={10.6} y0={0.3} y1={0.7} z0={FLOOR2 + 0.7} z1={FLOOR2 + 1.6} top="#9AA7B5" left="#8592A1" right="#717E8C" />
                <Box x0={2} x1={3.4} y0={0.6} y1={1.6} z0={FLOOR2} z1={FLOOR2 + 1.1} top="#D8CBB6" left="#BFB09A" right="#AD9E87" />
                <circle cx={iso([2.7, 1.1, FLOOR2 + 1.9])[0]} cy={iso([2.7, 1.1, FLOOR2 + 1.9])[1]} r={6} fill="#FFD98A" opacity={windowGlow} filter={`url(#${uid}-glow)`} />

                {/* telhado */}
                <polygon points={poly([[-0.5, -0.5, H - 0.3], [W + 0.5, -0.5, H - 0.3], [W + 0.5, D / 2, RIDGE], [-0.5, D / 2, RIDGE]])} fill="#7C838D" />
                <polygon points={poly([[-0.5, -0.5, H - 0.3], [-0.5, D / 2, RIDGE], [-0.5, D + 0.5, H - 0.3]])} fill="#AEB4BC" />
                <polygon points={poly([[-0.5, D / 2, RIDGE], [W + 0.5, D / 2, RIDGE], [W + 0.5, D + 0.5, H - 0.3], [-0.5, D + 0.5, H - 0.3]])} fill="#959CA6" />
                <polygon points={poly([[W + 0.5, D / 2, RIDGE], [W + 0.5, D + 0.5, H - 0.3], [W + 0.5, D + 0.5, H - 0.7], [W + 0.5, D / 2, RIDGE - 0.4]])} fill="#6B727C" />

                {/* painéis solares */}
                <g className={cn('hscene-panels', animate && 'is-animated')}>
                    {panels.map((quad, i) => (
                        <g key={i}>
                            <polygon points={poly(quad)} fill={`url(#${uid}-glass)`} stroke="#C9D3E0" strokeWidth={1} />
                            <polygon points={poly(quad)} fill="#FFFFFF" className="hscene-shine" style={{ animationDelay: `${(i % 4) * 0.25}s` }} />
                        </g>
                    ))}
                </g>

                {/* inversor (caixa verde) */}
                <Box x0={0.3} x1={1.5} y0={5.7} y1={7.1} z0={0} z1={2.2} top="#7EE2A8" left="#2FB36B" right="#239A59" />
                <polygon points={poly([[0.55, 7.1, 1.7], [1.25, 7.1, 1.7], [1.25, 7.1, 1.95], [0.55, 7.1, 1.95]])} fill="#0F3D24" />
                <circle cx={iso([0.9, 7.1, 1.3])[0]} cy={iso([0.9, 7.1, 1.3])[1]} r={2.6} className={cn('hscene-led', generating && 'is-on', animate && 'is-animated')} />

                {/* poste e rede */}
                <path d={path([[GRID_POLE_X, D - 1, 0], [GRID_POLE_X, D - 1, 7.4]])} stroke="#9AA1AB" strokeWidth={4} strokeLinecap="round" />
                <path d={path([[GRID_POLE_X - 1.3, D - 1, 6.6], [GRID_POLE_X + 1.3, D - 1, 6.6]])} stroke="#9AA1AB" strokeWidth={3} strokeLinecap="round" />
                <path d={`M ${iso([GRID_POLE_X + 1.3, D - 1, 6.6]).join(' ')} Q ${iso([GRID_POLE_X + 4, D - 3, 5]).join(' ')} ${iso([GRID_POLE_X + 6, D - 5, 6.4]).join(' ')}`} stroke="#9AA1AB" strokeWidth={1.4} fill="none" />

                {/* cabos com energia correndo */}
                <g className="hscene-cables" style={{ ['--hscene-flow' as string]: `${flowSeconds}s` }}>
                    {Object.entries(CABLES).map(([key, d]) => (
                        <g key={key}>
                            <path d={d} className="hscene-cable-base" />
                            {generating && (
                                <path
                                    d={d}
                                    data-testid="scene-flow"
                                    className={cn('hscene-cable-flow', animate && 'is-animated')}
                                    filter={`url(#${uid}-glow)`}
                                />
                            )}
                        </g>
                    ))}
                </g>

                {/* chamadas */}
                <Callout anchor={ANCHORS.solar} labelY={40} x={150} value={offline ? '—' : formatKw(power)} label="Solar" />
                <Callout
                    anchor={ANCHORS.house}
                    labelY={40}
                    x={600}
                    value={houseKw != null && !offline ? formatKw(houseKw) : '—'}
                    label={houseKw != null ? 'Casa (estimado)' : 'Casa'}
                    muted={houseKw == null}
                />
                <Callout anchor={ANCHORS.inverter} labelY={462} x={150} value={todayKwh != null && !offline ? formatKwh(todayKwh) : '—'} label="Inversor · hoje" />
                <Callout
                    anchor={ANCHORS.grid}
                    labelY={462}
                    x={690}
                    value={gridKw != null && !offline ? formatKw(gridKw) : '—'}
                    label={gridKw != null ? 'Rede (estimado)' : 'Rede'}
                    muted={gridKw == null}
                />
            </svg>

            <p className="relative z-10 border-t border-border/60 px-4 py-2.5 text-xs text-muted-foreground sm:px-5">
                {share != null
                    ? `A potência vem do inversor. A divisão entre casa e rede usa o autoconsumo do último ciclo da fatura (${Math.round(share * 100)}% usado direto na casa).`
                    : 'A potência vem do inversor. A divisão entre casa e rede aparece quando houver fatura com o ciclo de leitura calculado.'}
            </p>
        </section>
    );
}
