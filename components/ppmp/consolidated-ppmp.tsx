import { Amount } from '@/components/ui/amount'
import { Fragment } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { PPMP_STATUS_LABELS } from '@/lib/auth/permissions'
import { ppmpUnreadCount } from '@/lib/ppmp/model'
import { routes } from '@/lib/routes'
import { STAGE_LABELS, type PpmpListRow } from '@/components/ppmp/ppmp-table'

export interface ConsolidatedPpmpBand {
  departmentId: string
  departmentName: string
  rows: PpmpListRow[]
  /** The view's figure for the office; null when the rows on screen are filtered. */
  subtotal: { total: string | number; line_count: number; plan_count: number } | null
}

const COLUMNS = 8

/**
 * Every office's plans in one table, banded by office. An office's subtotal and
 * the city figure are the view's, printed as stated; nothing here adds a peso.
 * With a filter on they are left out altogether, because no view totals the
 * filtered rows and a subtotal over the visible ones would be a number the
 * database never produced.
 */
export function ConsolidatedPpmp({ bands, city, emptyMessage }: {
  bands: ConsolidatedPpmpBand[]
  city: { total: string | number; line_count: number; plan_count: number } | null
  emptyMessage: string
}) {
  return (
    <div className="pin-actions overflow-hidden rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Document</TableHead>
            <TableHead className="text-right">No.</TableHead>
            <TableHead>Stage</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Lines</TableHead>
            <TableHead className="text-right">Awaiting BAC</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead><span className="sr-only">Open</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {bands.length === 0 ? (
            <TableRow>
              <TableCell colSpan={COLUMNS} className="py-14 text-center text-muted-foreground">
                {emptyMessage}
              </TableCell>
            </TableRow>
          ) : null}
          {bands.map((band) => (
            <Fragment key={band.departmentId}>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableCell colSpan={COLUMNS} className="font-semibold">
                  {band.departmentName}
                </TableCell>
              </TableRow>
              {band.rows.map((row) => (
                <TableRow key={row.ppmp_id}>
                  <TableCell>{row.document}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.version_no}</TableCell>
                  <TableCell>{row.stage ? STAGE_LABELS[row.stage] : '—'}</TableCell>
                  <TableCell>
                    <Badge variant={row.status === 'issued' ? 'secondary' : 'outline'}>
                      {PPMP_STATUS_LABELS[row.status]}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{row.line_count}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.status === 'submitted' ? ppmpUnreadCount(row) : '—'}
                  </TableCell>
                  <TableCell className="text-right tabular-nums"><Amount value={row.total} /></TableCell>
                  <TableCell>
                    <Button asChild size="sm" variant="ghost">
                      <Link prefetch={false} href={routes.ppmp(row.ppmp_id) as never}>
                        Open <ArrowRight className="size-4" />
                        <span className="sr-only">{band.departmentName} {row.document}</span>
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {band.subtotal ? (
                <TableRow className="font-medium">
                  <TableCell colSpan={4}>Subtotal — {band.departmentName}</TableCell>
                  <TableCell className="text-right tabular-nums">{band.subtotal.line_count}</TableCell>
                  <TableCell />
                  <TableCell className="text-right tabular-nums">
                    <Amount value={band.subtotal.total} />
                  </TableCell>
                  <TableCell />
                </TableRow>
              ) : null}
            </Fragment>
          ))}
          {city ? (
            <TableRow className="bg-muted/50 font-semibold hover:bg-muted/50">
              <TableCell colSpan={4}>All offices</TableCell>
              <TableCell className="text-right tabular-nums">{city.line_count}</TableCell>
              <TableCell />
              <TableCell className="text-right tabular-nums"><Amount value={city.total} /></TableCell>
              <TableCell />
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
    </div>
  )
}
