import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { GET } from '@/app/api/ppmp/[id]/export/route'
import { buildPpmpExportData } from '@/lib/ppmp/export-data'

vi.mock('@/lib/auth/session', () => ({ requireSession: vi.fn(async () => ({})) }))
vi.mock('@/lib/ppmp/export-data', () => ({ buildPpmpExportData: vi.fn() }))

const call = () => GET(
  new NextRequest('http://localhost/api/ppmp/plan/export'),
  { params: Promise.resolve({ id: 'plan' }) },
)

describe('GET /api/ppmp/[id]/export', () => {
  // Braced: a function returned from beforeEach runs as its teardown.
  beforeEach(() => { vi.mocked(buildPpmpExportData).mockReset() })

  it('says 404 when there is nothing to print', async () => {
    vi.mocked(buildPpmpExportData).mockResolvedValue(null)
    const response = await call()
    expect(response.status).toBe(404)
    expect((await response.json()).error).toContain('nothing to export')
  })

  it('says 500, and not "nothing to export", when a read fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(buildPpmpExportData).mockRejectedValue(new Error('statement timeout'))
    const response = await call()
    expect(response.status).toBe(500)
    const { error } = await response.json()
    expect(error).toContain('could not be read')
    expect(error).not.toContain('nothing to export')
    expect(error).not.toContain('statement timeout')
    logged.mockRestore()
  })
})
