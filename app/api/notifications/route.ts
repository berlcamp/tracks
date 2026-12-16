import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { getSessionContext } from '@/lib/auth/session'
import { toNotifications, type NotificationRow } from '@/lib/notifications/model'
import { createClient } from '@/lib/supabase/server'

/**
 * The bell. A route and not a server action, because it is asked every minute and
 * actions run one at a time: a save would wait behind it.
 */
const headers = { 'Cache-Control': 'no-store' }

export async function GET() {
  const session = await getSessionContext()
  if (!session) return NextResponse.json({ error: 'Sign in again.' }, { status: 401, headers })

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('my_notifications')
  if (error) {
    return NextResponse.json({ error: 'Notifications could not be read.' }, { status: 500, headers })
  }
  return NextResponse.json(
    { items: toNotifications((data ?? []) as NotificationRow[], session.role) }, { headers })
}

const seenSchema = z.object({ until: z.string().min(1).max(40) })

export async function POST(request: NextRequest) {
  const session = await getSessionContext()
  if (!session) return NextResponse.json({ error: 'Sign in again.' }, { status: 401, headers })

  const parsed = seenSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success || Number.isNaN(Date.parse(parsed.data.until))) {
    return NextResponse.json({ error: 'Not a time.' }, { status: 400, headers })
  }
  const supabase = await createClient()
  // Passed on as it came: Date would drop the microseconds and leave the newest unread.
  const { error } = await supabase.rpc('mark_notifications_seen', { p_until: parsed.data.until })
  if (error) return NextResponse.json({ error: 'Could not be saved.' }, { status: 500, headers })
  return new NextResponse(null, { status: 204, headers })
}
