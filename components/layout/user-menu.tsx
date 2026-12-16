'use client'

import { ChevronDown, LogOut } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { createClient } from '@/lib/supabase/browser'
import { cn } from '@/lib/utils'

/** Who is signed in, at the right of the header. Narrow screens show the avatar alone. */
export function UserMenu({
  fullName, email, avatarUrl, roleLabel, compact = false,
}: {
  fullName: string
  email: string
  avatarUrl: string | null
  roleLabel: string
  /** Keeps to the avatar until the widest screens, where the header holds more. */
  compact?: boolean
}) {
  const router = useRouter()
  const initials = fullName.split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-10 shrink-0 gap-2 px-1.5" aria-label={`Account menu, ${fullName}`}>
          <Avatar className="size-8 rounded-lg">
            {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
            <AvatarFallback className="rounded-lg text-xs">{initials}</AvatarFallback>
          </Avatar>
          <span className={cn('hidden max-w-48 text-left leading-tight', compact ? '2xl:grid' : 'md:grid')}>
            <span className="truncate text-sm font-medium">{fullName}</span>
            <span className="truncate text-xs font-normal text-muted-foreground">{roleLabel}</span>
          </span>
          <ChevronDown className="hidden size-4 text-muted-foreground sm:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="grid text-sm leading-tight">
            <span className="truncate font-medium">{fullName}</span>
            <span className="truncate text-xs text-muted-foreground">{email}</span>
            <span className="mt-1 truncate text-xs text-muted-foreground">{roleLabel}</span>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={async () => {
            await createClient().auth.signOut()
            router.push('/login')
            router.refresh()
          }}
        >
          <LogOut className="size-4" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
