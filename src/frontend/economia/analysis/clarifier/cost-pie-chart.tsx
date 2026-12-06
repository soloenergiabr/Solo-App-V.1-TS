'use client'

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'
import { motion } from 'framer-motion'
import { formatBRL } from '@/frontend/telemetry-kit'

interface CostPieChartProps {
  availabilityCost: number
  publicLightingCost: number
  uncompensatedCost: number
  icmsCost?: number
  pisCofins?: number
  extraChargesTotal?: number
  totalPaid: number
}

const SEGMENTS = [
  { key: 'availability',  label: 'Disponibilidade',        color: 'var(--chart-1)' },
  { key: 'cip',           label: 'Ilum. Pública (CIP)',    color: 'var(--chart-2)' },
  { key: 'uncompensated', label: 'Consumo não compensado', color: 'var(--chart-4)' },
  { key: 'icms',          label: 'ICMS',                   color: 'var(--chart-3)' },
  { key: 'piscofins',     label: 'PIS/COFINS',             color: 'var(--chart-5)' },
  { key: 'extras',        label: 'Serviços/Parcelas',      color: 'var(--muted-foreground)' },
]

const fmt = (v: number) => formatBRL(v)

const CustomTooltip = ({ active, payload, total }: any) => {
  if (!active || !payload?.length) return null
  const item = payload[0].payload
  const pct = total > 0 ? ((item.value / total) * 100).toFixed(1) : '0'
  return (
    <div className="bg-popover border border-border px-3 py-2 shadow-popover text-sm rounded-xl">
      <p className="font-semibold text-foreground">{item.name}</p>
      <p className="text-muted-foreground tabular-nums">{fmt(item.value)} · {pct}%</p>
    </div>
  )
}

export function CostPieChart({
  availabilityCost,
  publicLightingCost,
  uncompensatedCost,
  icmsCost = 0,
  pisCofins = 0,
  extraChargesTotal = 0,
  totalPaid,
}: CostPieChartProps) {
  const raw = [
    { ...SEGMENTS[0], value: Math.max(0, availabilityCost) },
    { ...SEGMENTS[1], value: Math.max(0, publicLightingCost) },
    { ...SEGMENTS[2], value: Math.max(0, uncompensatedCost) },
    { ...SEGMENTS[3], value: Math.max(0, icmsCost) },
    { ...SEGMENTS[4], value: Math.max(0, pisCofins) },
    { ...SEGMENTS[5], value: Math.max(0, extraChargesTotal) },
  ]
  const data = raw.filter((d) => d.value > 0)
  const total = data.reduce((s, d) => s + d.value, 0)

  if (data.length === 0) {
    return (
      <div className="border border-border bg-card p-5 rounded-2xl shadow-surface">
        <p className="solo-label mb-2">Composição de custos</p>
        <p className="text-sm text-muted-foreground">Dados insuficientes para exibir o gráfico.</p>
      </div>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.1 }}
      className="border border-border bg-card p-5 rounded-2xl shadow-surface"
    >
      <p className="solo-label mb-3">Composição de custos</p>
      <div className="relative h-[220px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius={58}
              outerRadius={92}
              paddingAngle={2}
              dataKey="value"
              stroke="var(--card)"
              strokeWidth={2}
            >
              {data.map((entry) => (
                <Cell key={entry.key} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip content={<CustomTooltip total={total} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Total da conta</span>
          <span className="mt-1 max-w-[120px] truncate font-display text-lg font-semibold tabular-nums text-foreground">{fmt(totalPaid)}</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2">
        {data.map((d) => (
          <div key={d.key} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
            <span className="text-xs text-muted-foreground">{d.label}</span>
          </div>
        ))}
      </div>
    </motion.div>
  )
}
