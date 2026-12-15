/**
 * A static rendering of the AIP grid, shown on the landing page.
 *
 * It is deliberately the real thing in miniature — sector band, department band,
 * the column-C group row, the (8)-(12) money columns, a subtotal — because the
 * single question every planning officer asks first is "does it look like our
 * Excel file?"
 */
const COLUMNS = [
  'AIP Ref. Code', 'Program / Project / Activity', 'Office',
  'Start', 'Completion', 'Funding', 'PS', 'MOOE', 'CO', 'Total',
]

const SHEETS = ['Public Services', 'Economic Services', 'Social Services', 'Summary']

const ROWS: Array<{ code: string; description: string; office: string; funding: string
  ps?: string; mooe?: string; co?: string; total: string }> = [
  { code: '1000-000-2-1-01-001-001-001',
    description: 'Administrative Cost for Salaries, Wages, and Benefits',
    office: 'CMO', funding: 'GF', ps: '86,222,053.00', total: '86,222,053.00' },
  { code: '1000-000-2-1-01-001-001-002',
    description: 'Administrative Cost for Travelling (Local)',
    office: 'CMO', funding: 'GF', mooe: '7,000,000.00', total: '7,000,000.00' },
  { code: '1000-000-2-1-01-001-001-030',
    description: 'Acquisition of Office Equipment',
    office: 'CMO', funding: 'GF', co: '20,000,000.00', total: '20,000,000.00' },
]

export function WorksheetPreview() {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card shadow-xl">
      <p className="border-b border-border px-4 py-3 text-sm font-semibold">
        CY 2027 Annual Investment Program
      </p>
      {/* Focusable, so a keyboard can scroll it where it is wider than the screen. */}
      <div className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
           role="region" aria-label="Sample of the AIP worksheet" tabIndex={0}>
        <table className="w-full min-w-[52rem] border-collapse text-xs">
          <thead>
            <tr className="bg-muted/40">
              {COLUMNS.map((column) => (
                <th key={column} scope="col"
                    className="border border-border/70 px-2.5 py-2 text-left font-semibold text-muted-foreground">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={COLUMNS.length}
                  className="border border-border/70 bg-[#76923c] px-2.5 py-1.5 font-bold text-black">
                GENERAL PUBLIC SECTOR
              </td>
            </tr>
            <tr>
              <td colSpan={COLUMNS.length}
                  className="border border-border/70 px-2.5 py-1.5 font-semibold">
                City Mayor&apos;s Office (CMO)
              </td>
            </tr>
            <tr>
              <td colSpan={COLUMNS.length}
                  className="border border-border/70 px-2.5 py-1.5 pl-6 font-medium text-muted-foreground">
                General and Administrative Operation
              </td>
            </tr>
            {ROWS.map((row) => (
              <tr key={row.code} className="hover:bg-muted/30">
                <td className="border border-border/70 px-2.5 py-1.5 font-mono text-[0.7rem] whitespace-nowrap">{row.code}</td>
                <td className="border border-border/70 px-2.5 py-1.5">{row.description}</td>
                <td className="border border-border/70 px-2.5 py-1.5 whitespace-nowrap">{row.office}</td>
                <td className="border border-border/70 px-2.5 py-1.5 whitespace-nowrap">Jan 2027</td>
                <td className="border border-border/70 px-2.5 py-1.5 whitespace-nowrap">Dec 2027</td>
                <td className="border border-border/70 px-2.5 py-1.5 text-center">{row.funding}</td>
                <td className="border border-border/70 px-2.5 py-1.5 text-right tabular-nums">{row.ps ?? ''}</td>
                <td className="border border-border/70 px-2.5 py-1.5 text-right tabular-nums">{row.mooe ?? ''}</td>
                <td className="border border-border/70 px-2.5 py-1.5 text-right tabular-nums">{row.co ?? ''}</td>
                <td className="border border-border/70 px-2.5 py-1.5 text-right tabular-nums">{row.total}</td>
              </tr>
            ))}
            <tr className="bg-[#d6e3bc] font-semibold text-neutral-900">
              <td colSpan={6} className="border border-border/70 px-2.5 py-1.5">
                City Mayor&apos;s Office (CMO) TOTAL
              </td>
              <td className="border border-border/70 px-2.5 py-1.5 text-right tabular-nums">86,222,053.00</td>
              <td className="border border-border/70 px-2.5 py-1.5 text-right tabular-nums">7,000,000.00</td>
              <td className="border border-border/70 px-2.5 py-1.5 text-right tabular-nums">20,000,000.00</td>
              <td className="border border-border/70 px-2.5 py-1.5 text-right tabular-nums">113,222,053.00</td>
            </tr>
          </tbody>
        </table>
      </div>
      {/* The workbook's own sheets, the way a spreadsheet shows them. */}
      <ul className="flex overflow-hidden border-t border-border bg-muted text-xs whitespace-nowrap text-muted-foreground">
        {SHEETS.map((sheet, index) => (
          <li key={sheet}
              className={index === 0
                ? 'border-r border-border bg-card px-4 py-2.5 font-semibold text-foreground'
                : 'border-r border-border px-4 py-2.5'}>
            {sheet}
          </li>
        ))}
      </ul>
    </div>
  )
}
