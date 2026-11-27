'use client'

import { Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** The print page's one control. It hides itself from the page it prints. */
export function PrintButton({ label = 'Print' }: { label?: string }) {
  return (
    <Button className="deck-print-hide" onClick={() => window.print()}>
      <Printer className="size-4" /> {label}
    </Button>
  )
}
