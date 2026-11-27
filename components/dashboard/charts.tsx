'use client'

// The dashboard's charts.
//
// These are not the presentation deck's. The deck sizes everything as a share
// of a 16:9 slide so that one component typesets on a projector and on A4; a
// dashboard panel is a box in a grid read at arm's length, so these are sized
// in pixels, carry an axis where the scale matters, and answer a hover.
//
// The chart type follows the figures, as it does on the deck:
//   line             time — the twelve months of the execution year
//   horizontal bars  a ranking with long names — sectors, offices, stages
//
// Nothing here computes a figure. Every `value` and `display` arrived from the
// database through `presentation_deck()`; this file decides length and colour.
// The one formatter applied here, `compactPeso`, changes the unit of a tick.

import {
  Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, XAxis, YAxis,
} from 'recharts'
import {
  ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig,
} from '@/components/ui/chart'
import { compactPeso } from '@/lib/reports/deck'
import { cn } from '@/lib/utils'

/** ChartContainer ships `aspect-video`; a dashboard panel gives the height. */
const FRAME = 'aspect-auto w-full'

function Empty({ message, className }: { message: string; className?: string }) {
  return (
    <div className={cn('flex items-center justify-center rounded-lg border border-dashed border-border',
      className)}>
      <p className="px-4 text-center text-sm text-muted-foreground">{message}</p>
    </div>
  )
}

function truncate(value: unknown, max: number): string {
  const text = String(value ?? '')
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

/**
 * An axis tick: "₱250K", "₱1.2M". Shorter than `compactPeso`, which carries two
 * decimals and a space and wraps onto two lines in an axis gutter. A tick is a
 * position on a scale, never a figure anybody reads off as the record — the
 * tooltip and the legend print those.
 */
const TICK = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 1 })
function tickPeso(value: unknown): string {
  const n = Number(value)
  if (!Number.isFinite(n) || n === 0) return '₱0'
  const abs = Math.abs(n)
  if (abs >= 1e9) return `₱${TICK.format(n / 1e9)}B`
  if (abs >= 1e6) return `₱${TICK.format(n / 1e6)}M`
  if (abs >= 1e3) return `₱${TICK.format(n / 1e3)}K`
  return `₱${TICK.format(n)}`
}

// ---------------------------------------------------------------------------
// The execution curve
// ---------------------------------------------------------------------------

export interface CurvePoint {
  label: string
  obligated: number
  disbursed: number
}

const CURVE: ChartConfig = {
  obligated: { label: 'Obligated', color: 'var(--viz-cat-1)' },
  disbursed: { label: 'Disbursed', color: 'var(--viz-cat-2)' },
}

/**
 * Cumulative obligation against disbursement, January to December.
 *
 * One axis, one unit: both series are pesos to date. The gap between the two
 * lines is money committed and not yet paid. The legend is drawn by the panel,
 * in HTML, with each series' figure beside its name — so identity never rests
 * on colour, and the orange line's low contrast on white is relieved by text.
 */
export function ExecutionCurve({ data }: { data: CurvePoint[] }) {
  const moved = data.some((d) => d.obligated > 0 || d.disbursed > 0)
  if (!moved) {
    return <Empty className="h-64" message="Nothing obligated or disbursed yet this year." />
  }

  return (
    <ChartContainer config={CURVE} className={cn(FRAME, 'h-64')}>
      <LineChart accessibilityLayer data={data} margin={{ top: 8, right: 12, bottom: 0, left: 4 }}>
        <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8}
               tickFormatter={(v) => String(v).slice(0, 3)} />
        <YAxis tickLine={false} axisLine={false} width={56} domain={[0, 'dataMax']}
               tickFormatter={tickPeso} />
        <ChartTooltip
          cursor={{ stroke: 'var(--border)' }}
          content={<ChartTooltipContent
            formatter={(value, name) => (
              <div className="flex w-full items-center justify-between gap-4">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <span aria-hidden className="size-2 rounded-[2px]"
                        style={{ background: `var(--color-${String(name)})` }} />
                  {CURVE[name as string]?.label as string} to date
                </span>
                <span className="font-mono font-medium tabular-nums text-foreground">
                  {compactPeso(Number(value))}
                </span>
              </div>
            )}
          />}
        />
        {(['obligated', 'disbursed'] as const).map((key) => (
          <Line key={key} type="monotone" dataKey={key} stroke={`var(--color-${key})`}
                strokeWidth={2} dot={false}
                activeDot={{ r: 5, strokeWidth: 2, stroke: 'var(--card)' }}
                isAnimationActive={false} />
        ))}
      </LineChart>
    </ChartContainer>
  )
}

// ---------------------------------------------------------------------------
// A ranking
// ---------------------------------------------------------------------------

export interface RankDatum {
  key: string
  label: string
  value: number
  /** The value written out, printed at the end of the bar. */
  display: string
  /** A second line for the tooltip: "18.4% of the programme · 112 PPAs". */
  note?: string
  /** Drawn in the attention colour: a returned stage, an over-ceiling fund. */
  flagged?: boolean
}

/**
 * The figure at the end of a bar, on one line. Recharts wraps a LabelList to
 * the width of its bar, which breaks "₱559.86 M" in two on a short one — and a
 * figure split across two lines reads as two figures.
 */
function EndLabel(props: unknown) {
  const { x, y, width, height, value } = props as {
    x?: number; y?: number; width?: number; height?: number; value?: unknown
  }
  if (x === undefined || y === undefined || value == null) return null
  return (
    <text x={x + (width ?? 0) + 8} y={y + (height ?? 0) / 2} dominantBaseline="central"
          className="fill-foreground font-mono text-xs tabular-nums">
      {String(value)}
    </text>
  )
}

/**
 * Horizontal bars, scaled to the largest row. Names read left to right, so the
 * category axis is the vertical one; the full name and the note are on hover.
 * The height follows the row count so a bar is never squeezed thinner than a
 * finger or stretched into a slab.
 */
export function RankBars({
  data, emptyMessage = 'Nothing to show yet.', nameWidth = 168, unit,
}: {
  data: RankDatum[]
  emptyMessage?: string
  nameWidth?: number
  /** What the measure is, in the tooltip: "Programmed", "PPAs". */
  unit?: string
}) {
  if (data.length === 0) return <Empty className="h-40" message={emptyMessage} />

  const height = Math.max(64, data.length * 34 + 12)
  const config: ChartConfig = { value: { label: unit ?? 'Value', color: 'var(--viz-series-1)' } }

  return (
    <ChartContainer config={config} className={FRAME} style={{ height }}>
      <BarChart accessibilityLayer data={data} layout="vertical"
                margin={{ top: 0, right: 92, bottom: 0, left: 0 }} barCategoryGap={8}>
        <XAxis type="number" dataKey="value" domain={[0, 'dataMax']} hide />
        <YAxis type="category" dataKey="label" width={nameWidth} tickLine={false}
               axisLine={false} interval={0} tick={{ width: nameWidth * 2 }}
               tickFormatter={(v) => truncate(v, Math.floor(nameWidth / 7))} />
        <ChartTooltip
          cursor={{ fill: 'var(--muted)', opacity: 0.6 }}
          content={<ChartTooltipContent
            hideIndicator
            labelKey="label"
            formatter={(_v, _n, item) => {
              const d = item?.payload as RankDatum | undefined
              return (
                <div className="flex flex-col gap-0.5">
                  <span className="font-mono font-medium tabular-nums text-foreground">
                    {unit ? `${unit}: ` : ''}{d?.display}
                  </span>
                  {d?.note ? <span className="text-muted-foreground">{d.note}</span> : null}
                </div>
              )
            }}
          />}
        />
        <Bar dataKey="value" radius={[0, 4, 4, 0]} isAnimationActive={false} maxBarSize={22}>
          {data.map((d) => (
            <Cell key={d.key} fill={d.flagged ? 'var(--warning)' : 'var(--viz-series-1)'} />
          ))}
          <LabelList dataKey="display" content={EndLabel} />
        </Bar>
      </BarChart>
    </ChartContainer>
  )
}
