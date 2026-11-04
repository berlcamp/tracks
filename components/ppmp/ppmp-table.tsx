import { Badge } from '@/components/ui/badge'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { PPMP_STATUS_LABELS } from '@/lib/auth/permissions'
import { moneyTotal } from '@/lib/format'
import type { PpmpStage, PpmpTotals } from '@/types/tracks'

export interface PpmpListRow extends PpmpTotals {
  /** The office, and which document of it this plan belongs to. */
  department_name: string
  document: string
}

const STAGE_LABELS: Record<PpmpStage, string> = {
  indicative: 'Indicative',
  final: 'Final',
}

/**
 * One line per plan. The total and the over-limit count are the view's; this
 * adds up nothing. A plan that has never been issued has no stage and prints a
 * dash rather than guessing which of the two it will be.
 */
export function PpmpTable({ rows, emptyMessage }: {
  rows: PpmpListRow[]
  emptyMessage: string
}) {
  return (
    <div className="rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Office</TableHead>
            <TableHead>Document</TableHead>
            <TableHead className="text-right">No.</TableHead>
            <TableHead>Stage</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Lines</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="text-right">Over limit</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={8} className="py-14 text-center text-muted-foreground">
                {emptyMessage}
              </TableCell>
            </TableRow>
          ) : null}
          {rows.map((row) => (
            <TableRow key={row.ppmp_id}>
              <TableCell className="font-medium">{row.department_name}</TableCell>
              <TableCell>{row.document}</TableCell>
              <TableCell className="text-right tabular-nums">{row.version_no}</TableCell>
              <TableCell>{row.stage ? STAGE_LABELS[row.stage] : '—'}</TableCell>
              <TableCell>
                <Badge variant={row.status === 'issued' ? 'secondary' : 'outline'}>
                  {PPMP_STATUS_LABELS[row.status]}
                </Badge>
              </TableCell>
              <TableCell className="text-right tabular-nums">{row.line_count}</TableCell>
              <TableCell className="text-right tabular-nums">{moneyTotal(row.total)}</TableCell>
              <TableCell className="text-right tabular-nums">
                {row.over_limit_count > 0 ? (
                  <Badge variant="destructive">{row.over_limit_count}</Badge>
                ) : '—'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
