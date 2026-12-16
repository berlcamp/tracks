'use client'

import { Amount } from '@/components/ui/amount'
import { useMemo, useState } from 'react'
import {
  AlertTriangle, ArrowDownToLine, ArrowUpToLine, Check, CheckCircle2, ChevronDown,
  CircleDashed, FileText, Filter, History, Pencil, Plus, Trash2, Undo2,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  ALL_AUTHORS, ALL_SECTORS, NO_AUTHOR, buildGrid, canApproveTogether, canReviewTogether,
  filterRows, rowStanding,
  type RowStanding, type StandingFilter,
} from '@/lib/aip/grid-model'
import { REVIEW_STATUS_LABELS } from '@/lib/auth/permissions'
import {
  CATEGORIES, CATEGORY_LABELS, CATEGORY_SHORT, profileStanding, type CategoryFilter,
} from '@/lib/aip/profile'
import { schedule } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { PpaRowView, ReviewDecision } from '@/types/tracks'

/**
 * The AIP grid.
 *
 * It is a plain table on purpose. The office reads this document in Excel every
 * year, so the layout is theirs: sector band, department band, the column-C
 * heading rows, the numbered money columns, the subtotal rows. Editing is
 * through a modal — the cells themselves are never editable in place, which is
 * what keeps a mis-click from silently changing a figure in a submitted
 * programme.
 *
 * Rows are added the way a spreadsheet adds them: from a menu on the row you
 * are looking at, above it or below it. The menu lives in a leading column
 * outside the printed (1)–(15) numbering, because every printed column is
 * asserted against the real workbook by tests/aip-template.test.ts.
 */

export type RowPlacement = 'above' | 'below' | 'end'

export interface AipGridProps {
  rows: PpaRowView[]
  /** Open filtered to one sector. Ignored when no row here is in it. */
  initialSectorId?: string
  /** Which rows this viewer may open for editing. */
  canEdit: (row: PpaRowView) => boolean
  /** Mirrors tracks.can_modify_aip_structure: may rows be added or removed. */
  canAddRow: boolean
  /** Mirrors the ppas_delete policy, which turns on who wrote the row. */
  canDelete?: (row: PpaRowView) => boolean
  /** Mirrors tracks.review_ppa(): may this viewer decide on rows right now. */
  canReview?: boolean
  /** Show who wrote each row. Off for the printout view. */
  showAuthorColumn?: boolean
  /** Show column (0), the reading each row has had. Off for the printout view. */
  showReviewColumn?: boolean
  showDepartmentBands?: boolean
  onAdd?: (anchor: PpaRowView | null, placement: RowPlacement) => void
  onEdit?: (row: PpaRowView) => void
  onDelete?: (row: PpaRowView) => void
  onReview?: (row: PpaRowView, decision: ReviewDecision) => void
  /**
   * Decide on the ticked rows together. Passing it puts a checkbox on every row that is
   * waiting to be read or approved. Only ticked rows on screen are handed over, and for
   * an approval only those waiting.
   */
  onReviewSelected?: (rows: PpaRowView[], decision: ReviewDecision) => void
  /** Mirrors take_back_ppas: is the row with the head, and not decided on. */
  canTakeBack?: (row: PpaRowView) => boolean
  onTakeBack?: (row: PpaRowView) => void
  /**
   * Open the row's audit trail. Passing it puts "History" in every row's menu:
   * the trail is written by trigger on every change, and it is readable by
   * anyone provisioned, so there is no row on which it is withheld.
   */
  onHistory?: (row: PpaRowView) => void
  /**
   * Open a Development PPA's Project Profile. Passing it puts "Project profile"
   * in the menu of every Development row: to fill in where the viewer may edit
   * the row, to read where they may not.
   */
  onProfile?: (row: PpaRowView) => void
}

const HEAD = [
  { label: 'AIP Ref. Code', hint: '(1)', className: 'w-44' },
  { label: 'No.', hint: '(2)', className: 'w-12 text-center' },
  { label: 'Program / Project / Activity', hint: '(2)', className: 'min-w-72' },
  { label: 'Implementing Office', hint: '(3)', className: 'w-48' },
  { label: 'Start', hint: '(4)', className: 'w-28' },
  { label: 'Completion', hint: '(5)', className: 'w-28' },
  { label: 'Expected Output', hint: '(6)', className: 'min-w-64' },
  { label: 'Funding', hint: '(7)', className: 'w-28' },
  { label: 'PS', hint: '(8)', className: 'w-36 text-right' },
  { label: 'MOOE', hint: '(9)', className: 'w-36 text-right' },
  { label: 'FE', hint: '(10)', className: 'w-32 text-right' },
  { label: 'CO', hint: '(11)', className: 'w-36 text-right' },
  { label: 'Total', hint: '(12)', className: 'w-36 text-right' },
]

const STANDINGS: RowStanding[] = ['draft', 'pending', 'approved', 'returned']
const standingLabel = (standing: RowStanding) =>
  standing === 'draft' ? 'Draft' : REVIEW_STATUS_LABELS[standing]

const CELL = 'border border-border/70 px-2 py-1.5 align-top'

export function AipGrid({
  rows, initialSectorId, canEdit, canAddRow, canDelete, canReview = false,
  showReviewColumn = false, showAuthorColumn = false,
  showDepartmentBands = true, onAdd, onEdit, onDelete, onReview, onHistory, onProfile,
  canTakeBack, onTakeBack, onReviewSelected,
}: AipGridProps) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<CategoryFilter>('all')

  const [chosenSector, setSector] = useState(initialSectorId ?? ALL_SECTORS)

  // The sectors the rows on screen are in, in printed order: the rows arrive that
  // way. A chosen one that is no longer here (its last row moved) filters nothing.
  const sectors = useMemo(() => [...new Map(rows.flatMap((row) =>
    row.row_kind === 'ppa' && row.sector_id
      ? [[row.sector_id, row.sector_heading ?? ''] as const] : []))], [rows])
  const sector = sectors.some(([id]) => id === chosenSector) ? chosenSector : ALL_SECTORS

  // Offered where the column is, so that a head can read one encoder's rows through.
  const authors = useMemo(() => [...new Map(rows.map((row) =>
    [row.created_by ?? NO_AUTHOR, row.author_name ?? 'Not recorded'] as const))], [rows])
  const [chosenAuthor, setAuthor] = useState<string>(ALL_AUTHORS)
  const author = showAuthorColumn && authors.some(([id]) => id === chosenAuthor)
    ? chosenAuthor : ALL_AUTHORS

  // Only where the review column is, and only the standings some row here has.
  const standings = useMemo(() => {
    const found = new Set(rows.filter((row) => row.row_kind === 'ppa').map(rowStanding))
    return STANDINGS.filter((value) => value !== 'draft' || found.has(value))
  }, [rows])
  const [chosenStanding, setStanding] = useState<StandingFilter>('all')
  const standing = showReviewColumn && chosenStanding !== 'all' && standings.includes(chosenStanding)
    ? chosenStanding : 'all'

  const isFiltered = query.trim().length > 0 || category !== 'all' || sector !== ALL_SECTORS
    || author !== ALL_AUTHORS || standing !== 'all'
  const filtered = useMemo(
    () => filterRows(rows, query, category, sector, author, standing),
    [rows, query, category, sector, author, standing])
  // PPAs, not headings: a heading over two sectors is in the list once for each.
  const ppaCount = (list: PpaRowView[]) => list.filter((row) => row.row_kind === 'ppa').length
  const grid = useMemo(
    () => buildGrid(filtered, { showDepartmentBands, filtered: isFiltered }),
    [filtered, showDepartmentBands, isFiltered],
  )

  // A tick counts only while its row is on screen: nobody decides on a row a filter has
  // hidden from them. It also lapses once the row has been decided on since, or the rows
  // just approved would still be ticked for whatever is pressed next.
  const [ticked, setTicked] = useState<ReadonlyMap<string, PpaRowView['review_status']>>(
    () => new Map())
  const isTicked = (row: PpaRowView) =>
    ticked.has(row.id) && ticked.get(row.id) === row.review_status
  const selectable = useMemo(
    () => (onReviewSelected ? filtered.filter(canReviewTogether) : []),
    [onReviewSelected, filtered])
  const selected = selectable.filter(isTicked)
  const approvable = selected.filter(canApproveTogether)
  const tick = (list: PpaRowView[], on: boolean) => setTicked((current) => {
    const next = new Map(current)
    for (const row of list) {
      if (on) next.set(row.id, row.review_status)
      else next.delete(row.id)
    }
    return next
  })

  // The menu column earns its place only if this viewer can do something. On a
  // returned AIP that is true for the returned rows alone, which is why canEdit
  // is consulted rather than canAddRow on its own.
  const interactive = useMemo(
    () => canAddRow || canReview || onHistory !== undefined || onProfile !== undefined
      || filtered.some(canEdit),
    [canAddRow, canReview, onHistory, onProfile, filtered, canEdit],
  )
  // The category is on screen only, like the review column: the AIP form has no
  // column for it, and every printed column is asserted against the workbook.
  const columnCount = HEAD.length + 1
    + (interactive ? 1 : 0)
    + (showReviewColumn ? 1 : 0)
    + (showAuthorColumn ? 1 : 0)

  const menuCell = (row: PpaRowView) => {
    if (!interactive) return null
    return (
      <td className={cn(CELL, 'pin-menu px-1', onReviewSelected ? 'w-16' : 'w-10')}>
        <div className="flex items-center gap-2">
          {onReviewSelected ? (
            canReviewTogether(row) ? (
              <Checkbox
                className="ml-1"
                checked={isTicked(row)}
                onCheckedChange={(on) => tick([row], on === true)}
                aria-label={`Select item ${row.item_no}`}
              />
            ) : <span className="ml-1 size-4 shrink-0" />
          ) : null}
          <RowMenu
            row={row}
            canEditRow={canEdit(row)}
            canModifyStructure={canAddRow}
            canDeleteRow={canDelete ? canDelete(row) : canAddRow}
            canReview={canReview && row.row_kind === 'ppa'}
            onAdd={onAdd}
            onEdit={onEdit}
            onDelete={onDelete}
            onReview={onReview}
            onHistory={onHistory}
            onProfile={onProfile}
            onTakeBack={canTakeBack?.(row) ? onTakeBack : undefined}
          />
        </div>
      </td>
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative max-w-sm flex-1">
          <Filter className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by description, ref. code, funding source…"
            className="pl-8"
          />
        </div>
        {sectors.length > 1 ? (
          <Select value={sector} onValueChange={setSector}>
            <SelectTrigger className="w-64" aria-label="Filter by sector">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_SECTORS}>All sectors</SelectItem>
              {sectors.map(([id, heading]) => (
                <SelectItem key={id} value={id}>{heading}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        {showAuthorColumn && (authors.length > 1 || (canReview && authors.length > 0)) ? (
          <Select value={author} onValueChange={setAuthor}>
            <SelectTrigger className="w-52" aria-label="Filter by encoder">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_AUTHORS}>All encoders</SelectItem>
              {authors.map(([id, name]) => (
                <SelectItem key={id} value={id}>{name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        {showReviewColumn ? (
          <Select value={standing} onValueChange={(value) => setStanding(value as StandingFilter)}>
            <SelectTrigger className="w-48" aria-label="Filter by review status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All review statuses</SelectItem>
              {standings.map((value) => (
                <SelectItem key={value} value={value}>{standingLabel(value)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        <Select value={category} onValueChange={(value) => setCategory(value as CategoryFilter)}>
          <SelectTrigger className="w-52" aria-label="Filter by category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {CATEGORIES.map((value) => (
              <SelectItem key={value} value={value}>{CATEGORY_LABELS[value]}</SelectItem>
            ))}
            <SelectItem value="none">No category set</SelectItem>
          </SelectContent>
        </Select>
        {isFiltered ? (
          <span className="text-sm text-muted-foreground">
            {ppaCount(filtered)} of {ppaCount(rows)} PPAs
          </span>
        ) : null}
      </div>

      {/* The table scrolls inside its own container; the page never scrolls
          sideways. */}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-muted">
            <tr>
              {interactive ? (
                <th className={cn(CELL, 'pin-menu', onReviewSelected ? 'w-16 px-1' : 'w-10')}>
                  {onReviewSelected ? (
                    <Checkbox
                      className="ml-1"
                      disabled={selectable.length === 0}
                      checked={selected.length === 0 ? false
                        : selected.length === selectable.length ? true : 'indeterminate'}
                      onCheckedChange={(on) => tick(selectable, on === true)}
                      aria-label="Select every row on screen"
                    />
                  ) : null}
                  <span className="sr-only">Row actions</span>
                </th>
              ) : null}
              {showReviewColumn ? (
                <th className={cn(CELL, 'w-28 font-semibold whitespace-nowrap')}>
                  <span className="block">Review</span>
                  <span className="block text-xs font-normal text-muted-foreground">
                    not printed
                  </span>
                </th>
              ) : null}
              {showAuthorColumn ? (
                <th className={cn(CELL, 'w-36 font-semibold whitespace-nowrap')}>
                  <span className="block">Encoded by</span>
                  <span className="block text-xs font-normal text-muted-foreground">
                    not printed
                  </span>
                </th>
              ) : null}
              <th className={cn(CELL, 'w-32 font-semibold whitespace-nowrap')}>
                <span className="block">Category</span>
                <span className="block text-xs font-normal text-muted-foreground">
                  not printed
                </span>
              </th>
              {HEAD.map((column) => (
                <th key={column.label}
                    className={cn(CELL, 'font-semibold whitespace-nowrap', column.className)}>
                  <span className="block">{column.label}</span>
                  <span className="block text-xs font-normal text-muted-foreground">
                    {column.hint}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.length === 0 ? (
              <tr>
                <td colSpan={columnCount} className="px-4 py-16 text-center text-muted-foreground">
                  {rows.length === 0 ? (
                    <div className="flex flex-col items-center gap-3">
                      <p>No programs, projects or activities yet.</p>
                      {canAddRow ? (
                        <Button size="sm" onClick={() => onAdd?.(null, 'end')}>
                          <Plus className="size-4" /> Add the first row
                        </Button>
                      ) : null}
                    </div>
                  ) : (
                    'No rows match this filter.'
                  )}
                </td>
              </tr>
            ) : null}

            {grid.map((entry) => {
              switch (entry.kind) {
                case 'sector':
                  return (
                    <tr key={entry.key}>
                      <td colSpan={columnCount}
                          className={cn(CELL, 'bg-[#76923c] font-semibold text-white')}>
                        {entry.heading}
                      </td>
                    </tr>
                  )
                case 'department':
                  return (
                    <tr key={entry.key}>
                      <td colSpan={columnCount} className={cn(CELL, 'font-semibold')}>
                        {entry.displayName}
                      </td>
                    </tr>
                  )
                case 'group':
                  return (
                    <tr key={entry.key} className="hover:bg-muted/40">
                      {menuCell(entry.row)}
                      {showReviewColumn ? <td className={cn(CELL, 'w-28')} /> : null}
                      {showAuthorColumn ? (
                        <td className={cn(CELL, 'w-36 text-xs text-muted-foreground')}>
                          {entry.row.author_name ?? ''}
                        </td>
                      ) : null}
                      <td className={cn(CELL, 'w-32')} />
                      <td colSpan={HEAD.length}
                          className={cn(CELL, 'font-semibold')}>
                        {entry.name}
                      </td>
                    </tr>
                  )
                case 'ppa': {
                  const row = entry.row
                  return (
                    <tr key={entry.key}
                        className={cn('hover:bg-muted/40', row.is_returned && 'bg-amber-500/10')}>
                      {menuCell(row)}
                      {showReviewColumn ? (
                        <td className={cn(CELL, 'w-28')}><ReviewBadge row={row} /></td>
                      ) : null}
                      {showAuthorColumn ? (
                        <td className={cn(CELL, 'w-36 text-xs text-muted-foreground')}>
                          {row.author_name ?? <span className="italic">not recorded</span>}
                        </td>
                      ) : null}
                      <td className={cn(CELL, 'w-32')}><CategoryCell row={row} /></td>
                      <td className={cn(CELL, 'whitespace-nowrap font-mono text-xs')}>{row.ref_code ?? ''}</td>
                      <td className={cn(CELL, 'text-center tabular-nums')}>{row.item_no ?? ''}</td>
                      <td className={CELL}>
                        <div className="flex items-start gap-2">
                          <span>{row.description}</span>
                          {row.is_returned ? (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Badge variant="outline"
                                       className="shrink-0 border-amber-500/50 text-amber-700 dark:text-amber-400">
                                  <AlertTriangle className="size-3" /> Returned
                                </Badge>
                              </TooltipTrigger>
                              <TooltipContent className="max-w-xs">
                                {row.open_return_reason}
                              </TooltipContent>
                            </Tooltip>
                          ) : null}
                        </div>
                      </td>
                      <td className={CELL}>{row.implementing_office ?? ''}</td>
                      <td className={cn(CELL, 'whitespace-nowrap')}>{schedule(row.start_date)}</td>
                      <td className={cn(CELL, 'whitespace-nowrap')}>{schedule(row.end_date)}</td>
                      <td className={cn(CELL, 'text-muted-foreground')}>{row.expected_output ?? ''}</td>
                      <td className={cn(CELL, 'text-center')}>{row.funding_source ?? ''}</td>
                      <td className={cn(CELL, 'text-right tabular-nums')}><Amount value={row.amount_ps} blankZero /></td>
                      <td className={cn(CELL, 'text-right tabular-nums')}><Amount value={row.amount_mooe} blankZero /></td>
                      <td className={cn(CELL, 'text-right tabular-nums')}><Amount value={row.amount_fe} blankZero /></td>
                      <td className={cn(CELL, 'text-right tabular-nums')}><Amount value={row.amount_co} blankZero /></td>
                      <td className={cn(CELL, 'text-right font-medium tabular-nums')}>
                        <Amount value={row.amount_total} />
                      </td>
                    </tr>
                  )
                }
                case 'departmentTotal':
                case 'sectorTotal': {
                  const isSector = entry.kind === 'sectorTotal'
                  return (
                    <tr key={entry.key}
                        className={cn(
                          'font-semibold',
                          isSector ? 'bg-[#76923c] text-white [&_[data-centavos]]:opacity-100' : 'bg-[#d6e3bc] text-neutral-900',
                        )}>
                      {interactive ? <td className={cn(CELL, 'w-10')} /> : null}
                      {showReviewColumn ? <td className={cn(CELL, 'w-28')} /> : null}
                      {showAuthorColumn ? <td className={cn(CELL, 'w-36')} /> : null}
                      <td className={cn(CELL, 'w-32')} />
                      <td colSpan={8} className={cn(CELL, 'text-right')}>
                        {entry.label}
                        {entry.filtered ? (
                          <span className="ml-2 font-normal opacity-80">(filtered rows only)</span>
                        ) : null}
                      </td>
                      <td className={cn(CELL, 'text-right tabular-nums')}><Amount value={entry.totals.ps} /></td>
                      <td className={cn(CELL, 'text-right tabular-nums')}><Amount value={entry.totals.mooe} /></td>
                      <td className={cn(CELL, 'text-right tabular-nums')}><Amount value={entry.totals.fe} /></td>
                      <td className={cn(CELL, 'text-right tabular-nums')}><Amount value={entry.totals.co} /></td>
                      <td className={cn(CELL, 'text-right tabular-nums')}><Amount value={entry.totals.total} /></td>
                    </tr>
                  )
                }
              }
            })}
          </tbody>
        </table>
      </div>

      {/* Follows the reader down a long grid, so the button is there at the last tick. */}
      {onReviewSelected && selected.length > 0 ? (
        <div className="sticky bottom-4 z-20 flex flex-wrap items-center gap-3 self-center rounded-lg border border-border bg-background px-4 py-3 text-sm shadow-lg">
          <span className="font-medium" aria-live="polite">
            {selected.length} PPA{selected.length === 1 ? '' : 's'} selected
          </span>
          <Button size="sm" variant="ghost" onClick={() => setTicked(new Map())}>Clear</Button>
          <Button size="sm" variant="outline" onClick={() => onReviewSelected(selected, 'returned')}>
            <Undo2 className="size-4" /> Return for revision
          </Button>
          {approvable.length > 0 ? (
            <Button size="sm" onClick={() => onReviewSelected(approvable, 'approved')}>
              <Check className="size-4" />
              {approvable.length === selected.length
                ? 'Approve selected' : `Approve the ${approvable.length} waiting`}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/**
 * What a viewer may do to one row. The contents are computed per row rather
 * than per screen: on a returned AIP only the returned items open, and nothing
 * may be added or removed, which is what can_modify_aip_structure enforces in
 * the database.
 */
function RowMenu({
  row, canEditRow, canModifyStructure, canDeleteRow, canReview,
  onAdd, onEdit, onDelete, onReview, onHistory, onProfile, onTakeBack,
}: {
  row: PpaRowView
  canEditRow: boolean
  canModifyStructure: boolean
  canDeleteRow: boolean
  canReview: boolean
  onAdd?: (anchor: PpaRowView | null, placement: RowPlacement) => void
  onEdit?: (row: PpaRowView) => void
  onDelete?: (row: PpaRowView) => void
  onReview?: (row: PpaRowView, decision: ReviewDecision) => void
  onHistory?: (row: PpaRowView) => void
  onProfile?: (row: PpaRowView) => void
  onTakeBack?: (row: PpaRowView) => void
}) {
  const label = row.row_kind === 'header' ? row.description : `item ${row.item_no}`
  const hasProfile = onProfile !== undefined && row.row_kind === 'ppa'
    && row.category === 'development'
  if (!canEditRow && !canModifyStructure && !canDeleteRow && !canReview && !onHistory
      && !hasProfile && !onTakeBack) {
    return null
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="ghost" className="size-7"
                aria-label={`Actions for ${label}`}>
          <ChevronDown className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {canReview ? (
          <>
            <DropdownMenuItem onSelect={() => onReview?.(row, 'approved')}>
              <Check className="size-4" />
              {row.review_status === 'approved' ? 'Approve again' : 'Approve'}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onReview?.(row, 'returned')}>
              <Undo2 className="size-4" /> Return for revision
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        ) : null}

        {canModifyStructure ? (
          <>
            <DropdownMenuItem onSelect={() => onAdd?.(row, 'above')}>
              <ArrowUpToLine className="size-4" /> Add row above
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onAdd?.(row, 'below')}>
              <ArrowDownToLine className="size-4" /> Add row below
            </DropdownMenuItem>
          </>
        ) : null}

        {canEditRow ? (
          <>
            {canModifyStructure ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem onSelect={() => onEdit?.(row)}>
              <Pencil className="size-4" /> Edit row
            </DropdownMenuItem>
          </>
        ) : null}

        {onTakeBack ? (
          <DropdownMenuItem onSelect={() => onTakeBack(row)}>
            <Undo2 className="size-4" /> Take back from the head
          </DropdownMenuItem>
        ) : null}

        {hasProfile ? (
          <>
            {canEditRow ? null : canModifyStructure ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem onSelect={() => onProfile?.(row)}>
              <FileText className="size-4" />
              {canEditRow ? 'Project profile' : 'View project profile'}
            </DropdownMenuItem>
          </>
        ) : null}

        {onHistory ? (
          <>
            {canEditRow || canModifyStructure || canReview ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem onSelect={() => onHistory(row)}>
              <History className="size-4" /> History
            </DropdownMenuItem>
          </>
        ) : null}

        {canDeleteRow ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => onDelete?.(row)}>
              <Trash2 className="size-4" /> Delete row
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * The row's category, and for a Development PPA whether its Project Profile is
 * complete — the thing that decides whether it can be approved.
 */
function CategoryCell({ row }: { row: PpaRowView }) {
  if (!row.category) {
    return <span className="text-xs italic text-muted-foreground">not set</span>
  }
  const standing = profileStanding(row)
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="text-xs font-medium">{CATEGORY_SHORT[row.category]}</span>
      {standing === 'complete' ? (
        <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-3" /> Profile complete
        </span>
      ) : null}
      {standing === 'incomplete' ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={0}
                  className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
              <AlertTriangle className="size-3" /> Profile incomplete
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            Missing: {row.profile_gaps.join('; ')}
          </TooltipContent>
        </Tooltip>
      ) : null}
    </div>
  )
}

/**
 * What has happened to this row, in the column the office reads down before
 * anything else. It is deliberately not one of the numbered columns: nothing
 * here is printed on the AIP form.
 */
function ReviewBadge({ row }: { row: PpaRowView }) {
  const status = rowStanding(row)
  const label = standingLabel(status)

  // Only its encoder sees a row before it is submitted to the head.
  if (status === 'draft') return <Badge variant="secondary">{label}</Badge>
  if (status === 'approved') {
    return (
      <Badge variant="outline"
             className="border-emerald-500/50 text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="size-3" /> Approved
      </Badge>
    )
  }
  if (status === 'returned') {
    const badge = (
      <Badge variant="outline"
             className="border-amber-500/50 text-amber-700 dark:text-amber-400">
        <AlertTriangle className="size-3" /> For revision
      </Badge>
    )
    return row.review_remarks ? (
      <Tooltip>
        <TooltipTrigger asChild>{badge}</TooltipTrigger>
        <TooltipContent className="max-w-xs">{row.review_remarks}</TooltipContent>
      </Tooltip>
    ) : badge
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <CircleDashed className="size-3" /> {label}
    </span>
  )
}
