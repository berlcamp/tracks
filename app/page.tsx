import Link from 'next/link'
import { ArrowRight, Check, Landmark, ListChecks, Repeat, ShoppingCart, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SiteHeader } from '@/components/marketing/site-header'
import { SiteFooter } from '@/components/marketing/site-footer'
import { WorksheetPreview } from '@/components/marketing/worksheet-preview'
import { routes } from '@/lib/routes'

const WORKFLOW = [
  {
    icon: ListChecks,
    title: 'Departments encode, the head approves',
    body: 'Encoders enter their PPAs in a grid laid out like the AIP form. The department '
      + 'head approves or returns each one, then submits the office’s AIP.',
  },
  {
    icon: Repeat,
    title: 'City Planning reviews item by item',
    body: 'Individual line items go back to the department with a reason. The rest of the '
      + 'submission stays locked, so three corrections do not reopen two hundred rows.',
  },
  {
    icon: Landmark,
    title: 'The consolidated AIP goes out on paper',
    body: 'Print the workbook for the Local Development Council, the Mayor and the City '
      + 'Council. When the resolution comes back, record it against the programme.',
  },
  {
    icon: ShoppingCart,
    title: 'Offices plan their procurement',
    body: 'Each office lists what it will buy under its approved PPAs. The BAC Secretariat '
      + 'reviews and issues the plan, which prints as the PPMP form.',
  },
  {
    icon: Wallet,
    title: 'Budget allots, execution is tracked',
    body: 'Allotments, obligations and disbursements are recorded as transactions, so '
      + 'utilisation and physical accomplishment are always current.',
  },
]

const ROLES = [
  { name: 'Department Encoder', detail: 'Encodes PPAs and procurement lines, and submits PPAs to the department head.' },
  { name: 'Department Head', detail: 'Approves or returns each line, and submits the office’s AIP and PPMP.' },
  { name: 'City Planning Sector Officer', detail: 'Reads every submitted row, then approves it or sends it back with remarks.' },
  { name: 'City Planning Administrator', detail: 'Finalises the programme, and manages sectors, departments, periods and users.' },
  { name: 'Budget Office', detail: 'Records allotments and obligations.' },
  { name: 'Accounting Office', detail: 'Records disbursements against obligations.' },
  { name: 'BAC Secretariat', detail: 'Reviews and issues each office’s PPMP.' },
]

/** The form's numbered columns, as the exporter prints them. */
const FORM_COLUMNS: Array<{ label: string; numbers: Array<[number, string]> }> = [
  { label: 'The project', numbers: [
    [1, 'AIP Reference Code'], [2, 'Program / Project / Activity'],
    [3, 'Implementing Office'], [4, 'Start Date'], [5, 'Completion Date'],
    [6, 'Expected Outputs'], [7, 'Funding Source'],
  ] },
  { label: 'Amount (In Pesos)', numbers: [
    [8, 'Personal Services'], [9, 'MOOE'], [10, 'Financial Expenses'],
    [11, 'Capital Outlay'], [12, 'Total'],
  ] },
  { label: 'Climate change', numbers: [
    [13, 'Adaptation'], [14, 'Mitigation'], [15, 'Typology Code'],
  ] },
]

/** A letter of the name that the acronym is made from. */
function Initial({ children }: { children: string }) {
  return <span className="font-bold text-blue-300">{children}</span>
}

/** Sign-in on a navy band: white, because the app's blue is too close to it. */
function SignInButton({ label }: { label: string }) {
  return (
    <Button asChild size="lg"
            className="h-12 bg-white px-6 text-slate-900 hover:bg-blue-100 focus-visible:ring-blue-300">
      <Link href={routes.login}>
        {label} <ArrowRight className="ml-1 size-4" aria-hidden />
      </Link>
    </Button>
  )
}

export default function LandingPage() {
  return (
    <div className="flex min-h-svh flex-col">
      <a href="#main"
         className="sr-only z-50 rounded-md bg-background px-4 py-3 font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Skip to content
      </a>
      <SiteHeader />

      <main id="main" className="flex-1">
        {/* Hero. The worksheet is pulled up over the band's lower edge. */}
        <section className="relative bg-sidebar text-sidebar-foreground">
          <div className="ledger-columns absolute inset-0" aria-hidden />
          <div className="relative mx-auto grid w-full max-w-6xl gap-12 px-6 pt-16 pb-48 lg:grid-cols-[1.15fr_1fr] lg:items-end lg:gap-16 lg:pt-24 lg:pb-56">
            <div>
              <p className="text-6xl leading-none font-bold tracking-tight text-white sm:text-7xl lg:text-8xl">
                TRACKS
              </p>
              <p className="mt-6 max-w-xl text-2xl leading-snug font-medium text-pretty text-white lg:text-3xl lg:leading-snug">
                <Initial>T</Initial>racking and <Initial>R</Initial>eporting
                of <Initial>A</Initial>ccomplishments, <Initial>C</Initial>ompliance,
                and <Initial>K</Initial>ey <Initial>S</Initial>ervices
              </p>
              <p className="mt-4 text-lg">
                a Results-based Management System <span className="whitespace-nowrap">(RbMS)</span>
              </p>
            </div>

            <div className="border-t border-white/20 pt-8 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-10">
              <h1 className="text-xl font-semibold text-white lg:text-2xl">
                The AIP your office already knows, without the version numbers
                in the filename.
              </h1>
              <p className="mt-4 text-pretty">
                TRACKS takes the Annual Investment Program from a department&apos;s first
                draft through consolidation, the council resolution, procurement planning,
                budget allotment and monitoring. It still prints the exact workbook you submit today.
              </p>
              <div className="mt-8">
                <SignInButton label="Sign in with Google" />
                <p className="mt-3 text-sm">
                  Access is by invitation from the City Planning Office.
                </p>
              </div>
            </div>
          </div>
        </section>

        <div className="relative mx-auto -mt-32 w-full max-w-6xl px-6 lg:-mt-40">
          <WorksheetPreview />
        </div>

        {/* How it works */}
        <section id="how" className="mx-auto w-full max-w-6xl scroll-mt-16 px-6 py-20 lg:py-28">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-semibold lg:text-4xl">
              One programme, many hands, no re-keying
            </h2>
            <p className="mt-4 text-muted-foreground text-pretty">
              The AIP passes between offices whether or not there is a system. TRACKS
              records each pass instead of starting a new spreadsheet.
            </p>
          </div>

          {/* One line through the steps: down the side on a phone, across on a desk. */}
          <ol className="mt-14 grid lg:grid-cols-5 lg:gap-8">
            {WORKFLOW.map((step, index) => (
              <li key={step.title}
                  className="relative flex gap-5 pb-10 last:pb-0 lg:block lg:pb-0">
                {index < WORKFLOW.length - 1 && (
                  <span aria-hidden
                        className="absolute top-12 bottom-0 left-6 w-px bg-primary/30 lg:top-6 lg:right-[-2rem] lg:bottom-auto lg:left-12 lg:h-px lg:w-auto" />
                )}
                <span className="relative flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <step.icon className="size-5" aria-hidden />
                </span>
                <div className="lg:mt-6">
                  <h3 className="text-lg font-semibold">{step.title}</h3>
                  <p className="mt-2 text-sm text-muted-foreground text-pretty">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Reports / export */}
        <section id="reports" className="scroll-mt-16 border-y border-border bg-muted/60">
          <div className="mx-auto grid w-full max-w-6xl gap-12 px-6 py-20 lg:grid-cols-2 lg:items-center lg:gap-16 lg:py-28">
            <div>
              <h2 className="text-3xl font-semibold lg:text-4xl">
                It prints your workbook, not a lookalike
              </h2>
              <p className="mt-4 text-muted-foreground text-pretty">
                The export reproduces the official form: the merged title block, the
                two-tier header with its numbered columns, the sector and department
                bands, the group rows, the subtotals and the SUMMARY sheet.
              </p>
              <ul className="mt-8 space-y-4">
                {[
                  'City Planning exports the consolidated programme, every sector.',
                  'A department exports only its own AIP, in the same layout.',
                  'Every figure is the one the database computed, with no live formulas to decay.',
                  'Amounts print in pesos, with the misleading caption corrected.',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-3">
                    <Check className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <figure className="rounded-lg border border-border bg-card p-6 shadow-md sm:p-8">
              <figcaption className="border-b border-border pb-4">
                <p className="text-lg font-semibold">Annual Investment Program (AIP)</p>
                <p className="text-sm text-muted-foreground">
                  By Program/ Project/ Activity by Sector
                </p>
              </figcaption>
              <div className="mt-5 grid gap-x-8 gap-y-6 sm:grid-cols-2">
                {FORM_COLUMNS.map((group, index) => (
                  <div key={group.label} className={index === 0 ? 'sm:row-span-2' : undefined}>
                    <h3 className="text-sm font-semibold">{group.label}</h3>
                    <ul className="mt-2 space-y-1.5 text-sm">
                      {group.numbers.map(([number, label]) => (
                        <li key={number} className="flex gap-2">
                          <span className="w-8 shrink-0 text-primary tabular-nums">({number})</span>
                          <span className="text-muted-foreground">{label}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </figure>
          </div>
        </section>

        {/* Roles */}
        <section id="roles"
                 className="mx-auto grid w-full max-w-6xl scroll-mt-16 gap-10 px-6 py-20 lg:grid-cols-[1fr_1.6fr] lg:gap-16 lg:py-28">
          <div>
            <h2 className="text-3xl font-semibold lg:text-4xl">Who uses it</h2>
            <p className="mt-4 text-muted-foreground text-pretty">
              A draft stays private to the office writing it. Once submitted, every office
              can read it, and each changes only its own part of the programme. Access is granted by the City Planning Office.
            </p>
          </div>
          <dl className="divide-y divide-border border-y border-border">
            {ROLES.map((role) => (
              <div key={role.name} className="grid gap-1 py-5 sm:grid-cols-[14rem_1fr] sm:gap-6">
                <dt className="font-semibold">{role.name}</dt>
                <dd className="text-muted-foreground text-pretty">{role.detail}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Sign in, again, for whoever read to the end */}
        <section className="bg-sidebar text-sidebar-foreground">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-8 px-6 py-16 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-2xl font-semibold text-white">Already invited?</h2>
              <p className="mt-2">
                Sign in with the Google account your invitation was sent to.
              </p>
            </div>
            <SignInButton label="Sign in to TRACKS" />
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
