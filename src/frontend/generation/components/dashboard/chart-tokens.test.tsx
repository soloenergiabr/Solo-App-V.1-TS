import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const files = [
  'time-series-chart.tsx',
  'type-distribution-chart.tsx',
  'inverters-comparison-chart.tsx',
  'adaptive-chart.tsx',
]

// Files that contain a Recharts <Tooltip> and must use --card as the tooltip background
const tooltipFiles = [
  'time-series-chart.tsx',
  'type-distribution-chart.tsx',
  'inverters-comparison-chart.tsx',
  'adaptive-chart.tsx',
]

describe('generation charts use valid design tokens', () => {
  for (const f of files) {
    it(`${f} has no double-wrapped hsl(var()) or stray hex`, () => {
      const src = readFileSync(join(__dirname, f), 'utf8')
      expect(src).not.toMatch(/hsl\(var\(/)
      expect(src).not.toContain('#8884d8')
      expect(src).not.toContain('#fff')
    })
  }

  for (const f of tooltipFiles) {
    it(`${f} tooltip background uses a surface token (--card/--popover) or the shared GlowChart`, () => {
      const src = readFileSync(join(__dirname, f), 'utf8')
      expect(src).toMatch(/backgroundColor: 'var\(--(card|popover)\)'|<GlowChart/)
    })
  }
})
