import { Download } from 'lucide-react'
import { STAGE_LABELS } from '@/components/ppmp/ppmp-table'
import { routes } from '@/lib/routes'
import type { PpmpVersion } from '@/types/tracks'

/**
 * The versions this plan has issued, newest first. Each stands as it was printed:
 * nothing done to the plan afterwards changes one.
 */
export function PpmpVersions({ planId, versions }: {
  planId: string
  versions: Pick<PpmpVersion, 'id' | 'version_no' | 'stage' | 'issued_at'>[]
}) {
  if (versions.length === 0) return null

  return (
    <section aria-label="Issued versions" className="rounded-lg border border-border px-4 py-3 text-sm">
      <h2 className="font-medium">Issued versions</h2>
      <ul className="mt-2 flex flex-col gap-1">
        {versions.map((version) => (
          <li key={version.id} className="flex flex-wrap items-baseline gap-x-3">
            <span className="font-medium">No. {version.version_no}</span>
            <span>{STAGE_LABELS[version.stage]}</span>
            <span className="text-xs text-muted-foreground">{issuedOn(version.issued_at)}</span>
            <a
              href={routes.ppmpExport(planId, version.version_no)}
              aria-label={`Export No. ${version.version_no} to Excel`}
              className="inline-flex items-center gap-1 text-xs underline-offset-2 hover:underline"
            >
              <Download className="size-3" /> Export
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function issuedOn(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString('en-PH', { day: 'numeric', month: 'short', year: 'numeric' })
}
