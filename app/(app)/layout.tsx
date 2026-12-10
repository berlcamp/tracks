import { getPeriods } from '@/lib/data/aip'
import { requireSession } from '@/lib/auth/session'
import { AppShell } from '@/components/layout/app-shell'

/**
 * Fully dynamic. Every page below this layout is authenticated and role-scoped;
 * a cached fragment leaking one department's figures into another's request is
 * exactly the breach RLS exists to prevent.
 */
export const dynamic = 'force-dynamic'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Asked together: the shell's demo banner reads the years, and the read is
  // cached for the request, so the page below shares it.
  const [session] = await Promise.all([requireSession(), getPeriods()])
  return <AppShell session={session}>{children}</AppShell>
}
