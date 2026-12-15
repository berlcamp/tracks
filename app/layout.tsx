import type { Metadata } from 'next'
import localFont from 'next/font/local'
import { Suspense } from 'react'
import { LoadingBar } from '@/components/layout/loading-bar'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ThemeProvider } from '@/components/layout/theme-provider'
import './globals.css'

/**
 * Typography: DM Sans for words, Inter for figures, JetBrains Mono for codes.
 * Inter because DM Sans has no tabular digits (its 1 is half the width of its 8,
 * so a column of pesos does not line up) and no peso sign. Self-hosted from app/fonts (Latin
 * subset, from Fontsource) rather than next/font/google, which downloads at
 * build time — and a failed download fails the whole build.
 */
const dmSans = localFont({
  variable: '--font-dm-sans',
  src: './fonts/dm-sans-latin-wght.woff2',
  weight: '100 1000',
  style: 'normal',
  display: 'swap',
})
const inter = localFont({
  variable: '--font-inter',
  src: './fonts/inter-latin-wght.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
})
/** The peso sign alone, which Fontsource keeps in the extended subset. */
const interPeso = localFont({
  variable: '--font-inter-peso',
  src: './fonts/inter-latin-ext-wght.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+20B1' }],
})
const jetbrainsMono = localFont({
  variable: '--font-jetbrains-mono',
  src: [
    { path: './fonts/jetbrains-mono-latin-400.woff2', weight: '400', style: 'normal' },
    { path: './fonts/jetbrains-mono-latin-500.woff2', weight: '500', style: 'normal' },
  ],
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'TRACKS — Annual Investment Program',
  description:
    'Annual Investment Program tracking for local government units: PPA encoding, '
    + 'consolidation, budget allotment, obligations, disbursements and monitoring.',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning
          className={`${dmSans.variable} ${inter.variable} ${interPeso.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-svh bg-background font-sans antialiased">
        <ThemeProvider>
          <Suspense fallback={null}><LoadingBar /></Suspense>
          <TooltipProvider delayDuration={300}>{children}</TooltipProvider>
          <Toaster richColors position="top-right" />
        </ThemeProvider>
      </body>
    </html>
  )
}
