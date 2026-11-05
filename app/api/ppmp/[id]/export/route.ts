import { NextResponse, type NextRequest } from 'next/server'
import { requireSession } from '@/lib/auth/session'
import { buildPpmpExportData } from '@/lib/ppmp/export-data'
import { buildPpmpWorkbook } from '@/lib/ppmp/workbook'

/**
 * A procurement plan as the GPPB form, or with `?version=n` an issued version as it
 * was printed.
 *
 * Authorization is the RLS-bound read underneath: a plan the caller may not read
 * comes back null, and this answers 404 rather than an empty workbook. A plan with
 * no lines has nothing to print and is a 404 as well.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await requireSession()
  const { id } = await params

  const notFound = () =>
    NextResponse.json({ error: 'Not found, or nothing to export yet.' }, { status: 404 })

  const asked = request.nextUrl.searchParams.get('version')
  if (asked !== null && !/^[1-9]\d{0,8}$/.test(asked)) return notFound()

  const built = await buildPpmpExportData(id, asked === null ? undefined : Number(asked))
  if (!built || built.data.bands.length === 0) return notFound()

  const buffer = await buildPpmpWorkbook(built.data).xlsx.writeBuffer()

  return new NextResponse(buffer as ArrayBuffer, {
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${built.filename}"`,
      'Cache-Control': 'no-store',
    },
  })
}
