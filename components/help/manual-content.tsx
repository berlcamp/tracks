import type { UserRole } from '@/types/tracks'
import type { OutlinePart } from './manual-toc'
import {
  Bullets, Callout, Faq, Flow, H3, Kbd, ManualPart, ManualSection, P, RefTable, Step, Steps, Ui,
} from './manual-blocks'

/**
 * The TRACKS user manual.
 *
 * Every label in here is the label on screen. When a button, menu item or
 * status is renamed, search this file for the old name — a manual that tells
 * somebody to press a button that no longer exists is worse than none.
 */

export const OUTLINE: OutlinePart[] = [
  {
    id: 'part-start', title: 'Getting started', sections: [
      { id: 'what-is-tracks', title: 'What TRACKS does' },
      { id: 'the-year', title: 'The year, from start to finish' },
      { id: 'signing-in', title: 'Signing in' },
      { id: 'the-screen', title: 'Finding your way around' },
      { id: 'roles', title: 'Roles and what each can do' },
      { id: 'several-offices', title: 'Working for more than one office' },
      { id: 'choosing-a-year', title: 'Choosing a programme year' },
    ],
  },
  {
    id: 'part-aip', title: 'The Annual Investment Program', sections: [
      { id: 'aip-documents', title: 'Your documents' },
      { id: 'aip-grid', title: 'Reading the AIP grid' },
      { id: 'aip-adding', title: 'Adding rows and headings' },
      { id: 'aip-to-head', title: 'Submitting your rows to the Department Head' },
      { id: 'aip-fields', title: 'Filling in a PPA' },
      { id: 'aip-editing', title: 'Editing, deleting and who may' },
      { id: 'aip-profile', title: 'The Project Profile' },
      { id: 'aip-dept-review', title: 'The head’s review and submitting' },
      { id: 'aip-planning-review', title: 'City Planning’s review' },
      { id: 'aip-returns', title: 'Correcting returned items' },
      { id: 'aip-forgot', title: 'If you forgot something after submitting' },
      { id: 'aip-lock', title: 'When a document is locked' },
      { id: 'aip-history', title: 'A row’s history' },
      { id: 'aip-timeline', title: 'An AIP’s timeline' },
      { id: 'aip-supplemental', title: 'Supplemental AIPs' },
      { id: 'aip-statutory', title: 'Statutory funds' },
      { id: 'aip-export', title: 'Exporting and printing' },
    ],
  },
  {
    id: 'part-consolidation', title: 'Consolidation and approval', sections: [
      { id: 'cons-view', title: 'The Consolidated AIP' },
      { id: 'cons-finalise', title: 'Finalising the programme' },
      { id: 'cons-paper', title: 'Tracking the paper: LDC, Mayor, Council' },
    ],
  },
  {
    id: 'part-reports', title: 'Dashboard and presentation', sections: [
      { id: 'dashboard', title: 'The dashboard' },
      { id: 'deck', title: 'The AIP Presentation' },
      { id: 'deck-present', title: 'Presenting and printing slides' },
    ],
  },
  {
    id: 'part-ppmp', title: 'Procurement planning (PPMP)', sections: [
      { id: 'ppmp-overview', title: 'How the PPMP fits in' },
      { id: 'ppmp-open', title: 'Opening PPMP encoding' },
      { id: 'ppmp-lines', title: 'Encoding procurement lines' },
      { id: 'ppmp-review', title: 'Review, submission and issue' },
      { id: 'ppmp-update', title: 'Updates, versions and the Final PPMP' },
      { id: 'ppmp-limits', title: 'Limits and the enacted budget' },
      { id: 'ppmp-consolidated', title: 'The Consolidated PPMP' },
    ],
  },
  {
    id: 'part-execution', title: 'Budget execution and monitoring', sections: [
      { id: 'budget-worklist', title: 'Budget & Obligations' },
      { id: 'budget-ledger', title: 'Recording allotments, obligations and payments' },
      { id: 'monitoring', title: 'Monitoring' },
      { id: 'progress', title: 'Reporting physical progress' },
    ],
  },
  {
    id: 'part-admin', title: 'Administration', sections: [
      { id: 'settings-reference', title: 'Reference data' },
      { id: 'settings-periods', title: 'AIP periods' },
      { id: 'settings-funds', title: 'Statutory funds and procurement modes' },
      { id: 'settings-access', title: 'Access: inviting and managing people' },
      { id: 'settings-demo', title: 'Demo mode' },
      { id: 'settings-act-as', title: 'Testing as another role' },
    ],
  },
  {
    id: 'part-reference', title: 'Reference', sections: [
      { id: 'statuses', title: 'Every status, explained' },
      { id: 'glossary', title: 'Glossary' },
      { id: 'faq', title: 'Troubleshooting and questions' },
    ],
  },
]

/** Where each role should start reading. */
export const ROLE_START: Record<UserRole, { summary: string; sections: string[] }> = {
  dept_encoder: {
    summary: 'You encode your office’s PPAs and, later, its procurement lines.',
    sections: ['aip-documents', 'aip-adding', 'aip-to-head', 'aip-fields', 'aip-profile', 'aip-returns', 'ppmp-lines'],
  },
  dept_head: {
    summary: 'You review every line your office encodes and sign for the submission.',
    sections: ['aip-dept-review', 'aip-editing', 'aip-returns', 'aip-statutory', 'ppmp-review', 'ppmp-update'],
  },
  planning_staff: {
    summary: 'You read every office’s submission, line by line, and accept it.',
    sections: ['aip-planning-review', 'cons-view', 'aip-history', 'deck', 'deck-present'],
  },
  planning_admin: {
    summary: 'You run the year: periods, access, finalising, the paper trail and PPMP opening.',
    sections: ['cons-finalise', 'cons-paper', 'ppmp-open', 'settings-periods', 'settings-access'],
  },
  budget: {
    summary: 'You record allotments and obligations, and the enacted budget for the PPMP.',
    sections: ['budget-worklist', 'budget-ledger', 'ppmp-limits', 'monitoring'],
  },
  accounting: {
    summary: 'You record disbursements against obligations.',
    sections: ['budget-worklist', 'budget-ledger', 'monitoring'],
  },
  bac_secretariat: {
    summary: 'You read every office’s PPMP, return lines, and issue the plans.',
    sections: ['ppmp-overview', 'ppmp-review', 'ppmp-update', 'ppmp-consolidated'],
  },
  viewer: {
    summary: 'You can read the programme, the plans and the reports.',
    sections: ['the-screen', 'cons-view', 'deck', 'monitoring'],
  },
}

const ALL_SECTIONS = new Map(OUTLINE.flatMap((p) => p.sections.map((s) => [s.id, s.title])))
export function sectionTitle(id: string): string {
  return ALL_SECTIONS.get(id) ?? id
}

const DEPT = 'Department Encoder'
const HEAD = 'Department Head'
const CPSO = 'City Planning Sector Officer'
const ADMIN = 'City Planning Administrator'
const BUDGET = 'Budget Office'
const ACCT = 'Accounting Office'
const BAC = 'BAC Secretariat'

export function ManualContent() {
  return (
    <div className="flex flex-col gap-12">
      {/* ------------------------------------------------------------------ */}
      <ManualPart id="part-start" number={1} title="Getting started"
        intro="What TRACKS is for, how to sign in, and how the screen is laid out." />

      <ManualSection id="what-is-tracks" title="What TRACKS does">
        <P>
          TRACKS is the City of Bayugan&apos;s system for the <strong>Annual Investment Program
          (AIP)</strong>. It replaces the spreadsheet that offices used to email back and forth:
          each department encodes its Programs, Projects and Activities (PPAs) directly into a grid
          laid out like the official AIP form, the City Planning Office reviews and consolidates
          them, and the finished programme prints back out as the official workbook.
        </P>
        <P>After the AIP is approved, the same system carries the programme forward:</P>
        <Bullets>
          <li>each office plans what it will buy under its approved PPAs, printed as the GPPB
            <strong> PPMP</strong> form;</li>
          <li>the Budget Office records <strong>allotments</strong> and <strong>obligations</strong>,
            and Accounting records <strong>disbursements</strong>;</li>
          <li>offices report <strong>physical progress</strong>, and everyone reads the
            <strong> monitoring report</strong>;</li>
          <li>City Planning presents the programme to the Mayor, the LDC and the City Council from
            the <strong>AIP Presentation</strong>.</li>
        </Bullets>
        <Callout kind="note" title="Every figure comes from one place">
          <p>
            Totals on screen, on the printed workbook and on the presentation slides are all
            calculated by the database, from the same rows. They cannot disagree. Amounts are in
            <strong> pesos</strong>, to the centavo.
          </p>
        </Callout>
      </ManualSection>

      <ManualSection id="the-year" title="The year, from start to finish">
        <P>One programme year moves through these stages. Each section of this manual covers one
          or more of them.</P>
        <Flow stages={[
          { title: 'Encode PPAs, then submit to the head', who: 'Department Encoders' },
          { title: 'Approve every row, then submit', who: 'Department Head' },
          { title: 'Read every row; approve or return', who: 'City Planning Sector Officer' },
          { title: 'Accept each submission', who: 'City Planning' },
          { title: 'Finalise and lock the programme', who: 'City Planning Administrator' },
          { title: 'LDC → Mayor → City Council', who: 'Paper trail, recorded by the Administrator' },
          { title: 'Plan procurement (PPMP)', who: 'Offices, read and issued by the BAC Secretariat' },
          { title: 'Allot and obligate', who: 'Budget Office' },
          { title: 'Disburse; report progress', who: 'Accounting Office; implementing offices' },
        ]} />
      </ManualSection>

      <ManualSection id="signing-in" title="Signing in">
        <Steps>
          <Step>Open TRACKS. On <Ui>Sign in to TRACKS</Ui>, choose <Ui>Continue with Google</Ui>.</Step>
          <Step>Sign in with the <strong>Google account the City Planning Office invited</strong>.
            The invitation is tied to that email address.</Step>
          <Step>The first time you sign in, TRACKS reads your invitation and sets up your access:
            your role and, if you belong to a department, your office. You land on the
            <Ui>Dashboard</Ui>.</Step>
        </Steps>
        <Callout kind="warning" title="“No access” after signing in">
          <p>
            You signed in with an account nobody invited, or your invitation was revoked or has
            expired. Sign out and try the address the invitation was sent to, or ask the City
            Planning Administrator to invite you (see <a className="underline" href="#settings-access">Access</a>).
          </p>
        </Callout>
        <P>To sign out, open your account menu at the right of the header.</P>
      </ManualSection>

      <ManualSection id="the-screen" title="Finding your way around">
        <H3>The sidebar</H3>
        <P>The sidebar on the left lists only the screens your role can use. It is grouped as:</P>
        <RefTable
          caption="Sidebar sections"
          head={['Section', 'Screens', 'Who sees them']}
          rows={[
            ['Overview', <Ui key="d">Dashboard</Ui>, 'Everyone'],
            ['Investment Program', <><Ui>Our AIP</Ui> or <Ui>Submissions</Ui>, <Ui>Consolidated AIP</Ui></>,
              '“Our AIP” for department accounts; “Submissions” and “Consolidated AIP” for City Planning, Budget, Accounting, BAC and viewers'],
            ['Procurement', <><Ui>PPMP</Ui>, <Ui>Consolidated PPMP</Ui>, <Ui>Enacted budget</Ui></>,
              'PPMP for everyone; Consolidated PPMP for city-wide roles; Enacted budget for Budget and the Administrator'],
            ['Reporting', <Ui key="r">AIP Presentation</Ui>, 'City-wide roles'],
            ['Execution', <><Ui>Budget &amp; Obligations</Ui>, <Ui>Monitoring</Ui></>,
              'Budget & Obligations for Budget, Accounting and City Planning; Monitoring for everyone'],
            ['Administration', <Ui key="s">Settings</Ui>, 'City Planning Administrator'],
            ['Help', <Ui key="h">User manual</Ui>, 'Everyone'],
          ]}
        />
        <Bullets>
          <li>Collapse the sidebar to icons with the button at the top-left of the header. TRACKS
            remembers your choice.</li>
          <li>The header shows the office you are working as, or <Ui>City-wide</Ui> for a
            city-wide role.</li>
          <li>The sun/moon button at the top-right switches between light and dark themes.</li>
        </Bullets>
        <H3>Notifications</H3>
        <P>The bell beside your name shows how many things have happened since you last looked, on
          the AIPs and PPAs your role answers for. Open it to read the last 30 days, and choose an
          entry to open its AIP. Your own actions are not listed.</P>
        <RefTable
          caption="Who is notified of what"
          head={['Role', 'Notified when']}
          rows={[
            [DEPT, 'A PPA you encoded is approved, returned, edited or deleted by someone else; your office’s AIP is submitted, returned or accepted'],
            [HEAD, 'An encoder submits rows or takes them back; City Planning approves, returns or edits your PPAs; returned items are corrected; the AIP is returned or accepted'],
            [CPSO, 'An office submits its AIP or corrects a returned item'],
            [ADMIN, 'The same, and when an AIP is accepted'],
            ['Offices and City Planning', 'The consolidated programme moves to the LDC, the Mayor, the Council, or is approved'],
            ['Budget, Accounting, BAC and viewers', 'The programme is approved or closed'],
          ]}
        />
        <P>If you work for more than one office, the bell shows the office you are working as.</P>
        <H3>Messages</H3>
        <P>After an action, a short message appears at the corner of the screen: green when it
          worked, red with the reason when it was refused. A refusal always says why — read it
          before trying again.</P>
      </ManualSection>

      <ManualSection id="roles" title="Roles and what each can do">
        <P>Every person holds one role. Department roles belong to an office; the others are
          <strong> city-wide</strong>.</P>
        <RefTable
          caption="Roles"
          head={['Role', 'Scope', 'What they do']}
          rows={[
            [DEPT, 'One office', 'Encodes PPAs and procurement lines; edits and deletes the rows they wrote.'],
            [HEAD, 'One office', 'Reviews every row submitted to them, may edit any of them, submits the AIP, submits and recalls the PPMP.'],
            [CPSO, 'City-wide', 'Reads every submitted row, approves or returns it, accepts submissions or returns them to the office, corrects figures on the Consolidated AIP.'],
            [ADMIN, 'City-wide', 'Everything City Planning does, plus Settings, finalising the programme, moving it along the paper trail, opening PPMP encoding and recording ordinances.'],
            [BUDGET, 'City-wide', 'Records allotments and obligations; records the enacted budget and PPA limits.'],
            [ACCT, 'City-wide', 'Records disbursements.'],
            [BAC, 'City-wide', 'Reads every office’s PPMP, returns lines, sends plans back and issues them.'],
            ['Viewer', 'City-wide', 'Reads everything their access allows; changes nothing.'],
          ]}
        />
        <Callout kind="note">
          <p>The buttons you see are the ones your role can use. Even so, the database checks
            every action again — if it refuses something, the message says which rule it hit.</p>
        </Callout>
      </ManualSection>

      <ManualSection id="several-offices" title="Working for more than one office" audience={[DEPT, HEAD]}>
        <P>
          One person may hold roles in several offices — say, an encoder in the CMO and the head of
          the CHO. You work as <strong>one office at a time</strong>.
        </P>
        <Steps>
          <Step>Open the <strong>office switcher</strong> at the top of the sidebar. It appears only
            if you hold more than one office.</Step>
          <Step>Choose the office you want to work as. The header and sidebar change to that office,
            and so does what you can edit.</Step>
          <Step>If you were inside a document when you switched, TRACKS takes you to that office&apos;s
            list instead, because the document belongs to the office you left.</Step>
        </Steps>
        <Callout kind="warning" title="One choice per browser, not per tab">
          <p>
            If you switch offices in one tab, a second tab still showing the old office will be
            refused when it saves. The message reads <Ui>Switch back to …</Ui> and names the office.
            Switch back, or reload the tab.
          </p>
        </Callout>
        <P>Your role does not follow you between offices: as the CHO head you have no encoder rights
          in the CMO&apos;s rows, and the other way round.</P>
      </ManualSection>

      <ManualSection id="choosing-a-year" title="Choosing a programme year">
        <P>
          Most screens open on the <strong>current programme year</strong>. Once more than one year
          exists, a <strong>year picker</strong> appears near the page title on Submissions, the
          Consolidated AIP and the PPMP screens. The chosen year is part of the page address, so a
          link you copy opens the same year for whoever you send it to.
        </P>
        <Bullets>
          <li>Only the current year offers <Ui>Start a document</Ui>.</li>
          <li>Every screen opens on the current programme year.</li>
        </Bullets>
      </ManualSection>

      {/* ------------------------------------------------------------------ */}
      <ManualPart id="part-aip" number={2} title="The Annual Investment Program"
        intro="Encoding, reviewing and submitting an office's AIP, and the documents filed beside it." />

      <ManualSection id="aip-documents" title="Your documents" audience={[DEPT, HEAD]}>
        <P>Open <Ui>Our AIP</Ui> (department accounts) or <Ui>Submissions</Ui> (City Planning). The
          page has two tables:</P>
        <Bullets>
          <li><strong>The annual programme</strong> — your office&apos;s annual AIP and any
            supplementals, side by side. They are separate documents with their own status and are
            never merged.</li>
          <li><strong>Statutory funds</strong> — the 20% CDF, 5% CDRRMF, 5% GAD and 1% LCPC
            documents your office has filed.</li>
        </Bullets>
        <P>Each row shows the document&apos;s status, the sectors its PPAs are in, its item count and
          total. Click a document to open it.</P>
        <H3>Filtering by sector and department</H3>
        <Bullets>
          <li><Ui>Sector</Ui> — keeps the documents with at least one PPA in that sector, whichever
            office filed them. Items and amounts then count <strong>only that sector&apos;s PPAs</strong>,
            and the page says so. <Ui>Open</Ui> takes you into the document already filtered to the
            sector.</li>
          <li><Ui>Department</Ui> — one office&apos;s documents. City-wide roles only; a department
            account already sees just its own office.</li>
          <li>The filters combine, and they are part of the page address, so you can bookmark your
            own sector&apos;s list. <Ui>Clear filters</Ui> brings everything back.</li>
        </Bullets>
        <H3>Starting a document</H3>
        <Steps>
          <Step>On the current year, choose <Ui>Start a document</Ui>.</Step>
          <Step>Pick what to start: the <strong>annual AIP</strong> (if your office has none yet), a
            <strong> supplemental</strong>, or a <strong>statutory fund</strong> your office is listed
            against and has not filed yet.</Step>
          <Step>The new document opens in <Ui>Draft</Ui>, empty, ready for its first row.</Step>
        </Steps>
        <Callout kind="note">
          <p>A fund appears in the menu only if the Administrator has listed your office against it
            in Settings. Ask them if a fund you file is missing.</p>
        </Callout>
      </ManualSection>

      <ManualSection id="aip-grid" title="Reading the AIP grid">
        <P>A document opens as a grid that follows the official AIP form, columns (1) to (15):</P>
        <RefTable
          caption="AIP columns"
          head={['Column', 'Heading', 'What goes in it']}
          rows={[
            ['(1)', 'AIP Ref. Code', 'The reference code, e.g. 1000-000-2-1-01-001-001-001. Free text; it does not change when rows move.'],
            ['(2)', 'No. / Program / Project / Activity', 'The item number and description. Numbers are assigned automatically and renumber themselves when rows are added or removed.'],
            ['(3)', 'Implementing Office', 'The office carrying it out.'],
            ['(4)–(5)', 'Start / Completion', 'Schedule of implementation.'],
            ['(6)', 'Expected Output', 'What the PPA will deliver.'],
            ['(7)', 'Funding Source', 'Where the money comes from, as written.'],
            ['(8)', 'PS', 'Personal Services.'],
            ['(9)', 'MOOE', 'Maintenance and Other Operating Expenses.'],
            ['(10)', 'FE', 'Financial Expenses.'],
            ['(11)', 'CO', 'Capital Outlay.'],
            ['(12)', 'Total', 'PS + MOOE + FE + CO, calculated for you.'],
            ['(13)–(15)', 'Climate change', 'Adaptation, mitigation and typology. Printed blank.'],
          ]}
        />
        <H3>What else is on the grid</H3>
        <Bullets>
          <li><strong>The row menu</strong> — a column before (1) with a menu on every row. It holds
            every action for that row: add above or below, edit, delete, review, project profile and
            history. It is never printed.</li>
          <li><strong>Headings</strong> — caption rows in column C (e.g. “Support to Tech4ed”). They
            take no item number and carry no money: numbering reads 37, heading, heading, 38.</li>
          <li><strong>Subtotals</strong> — per office and sector, as on the printed form. The sector is the PPA&apos;s
            own, so an office with PPAs in two sectors has a band and a subtotal under each.</li>
          <li><strong>Review</strong> and <strong>Encoded by</strong> columns — who has approved a
            row and who wrote it. On screen only.</li>
          <li><strong>Category</strong> — Personal Services, MOOE or Development PPA. On screen
            only; the printed form has no column for it. A row encoded before categories existed
            reads <Ui>not set</Ui>.</li>
        </Bullets>
        <H3>Filtering</H3>
        <P>
          Use the search box, the sector filter (shown when the rows are in more than one sector)
          and the category filter above the grid to narrow the rows. In a document you encode or
          review you can also filter by review status. When a
          filter is on, subtotals are recalculated over the visible rows only and are marked
          <Ui>(filtered rows only)</Ui>, so a filtered subtotal is never mistaken for the real one.
          A heading stays visible only if a row under it still matches.
        </P>
      </ManualSection>

      <ManualSection id="aip-adding" title="Adding rows and headings" audience={[DEPT, HEAD, CPSO]}>
        <P>Rows are added the way a spreadsheet adds them — next to an existing row.</P>
        <Steps>
          <Step>On an empty document, choose <Ui>Add the first row</Ui>. Otherwise open the row menu
            of the row next to where the new one belongs and choose <Ui>Add row above</Ui> or
            <Ui>Add row below</Ui>.</Step>
          <Step>Choose the <Ui>Row type</Ui>:
            <Bullets>
              <li><Ui>PPA row — a line of the programme</Ui>: a project or activity with dates and money.</li>
              <li><Ui>PPA header — a caption in column C</Ui>: a heading that groups the rows under it.
                A heading has only a description.</li>
            </Bullets>
          </Step>
          <Step>Fill in the form (see <a className="underline" href="#aip-fields">Filling in a PPA</a>)
            and choose <Ui>Add item</Ui> or <Ui>Add heading</Ui>.</Step>
        </Steps>
        <Callout kind="tip">
          <p>Any encoder of the office may add a row above or below anyone else&apos;s. Only editing
            and deleting depend on who wrote the row.</p>
        </Callout>
        <P>Rows may be added only while the document is a <Ui>Draft</Ui>. Once it is submitted or
          returned, no rows can be added.</P>
        <Callout kind="note" title="A draft is private">
          <p>While an AIP is a draft, an encoder sees only the rows they wrote (and rows with no
            author on record), and the item numbers and totals they see count only those. The
            department head sees a row once its encoder submits it. Nobody else, City Planning
            included, sees any row until the head submits the AIP. A document City Planning returns
            to the office is a draft again, and private again until it is resubmitted.</p>
        </Callout>
      </ManualSection>

      <ManualSection id="aip-to-head" title="Submitting your rows to the Department Head" audience={[DEPT, HEAD]}>
        <P>A new row is a <Ui>Draft</Ui> that only you can see. Your head can read and approve it
          only after you submit it.</P>
        <Steps>
          <Step>Encode all your rows. You can leave and come back; they are saved as you go.</Step>
          <Step>Choose <Ui>Submit to Department Head</Ui> and confirm. All your draft rows go
            together, with any your head returned to you. You cannot edit them after that.</Step>
          <Step>If you need to change one before the head has decided, choose <Ui>Take back from
            the head</Ui> in its row menu, or <Ui>Take back</Ui> for all of them.</Step>
          <Step>If the head returns a row it reads <Ui>For revision</Ui>. Correct it, then submit
            again.</Step>
        </Steps>
        <P>You can add more rows after submitting. They start as drafts and go with your next
          submission.</P>
        <P>The head sees which encoders still hold rows and how many, but not what they say, and
          cannot submit the AIP until they are in. If someone has stopped encoding for the office,
          the head can choose <Ui>Bring in rows left behind</Ui>. <Ui>Filter by encoder</Ui> shows
          the head one person&apos;s rows at a time. Rows the head adds need no submitting.</P>
      </ManualSection>

      <ManualSection id="aip-fields" title="Filling in a PPA" audience={[DEPT, HEAD]}>
        <RefTable
          caption="PPA form fields"
          head={['Field', 'Required', 'Notes']}
          rows={[
            ['Sector', 'Yes', 'The sector this PPA belongs to. Choose by what the PPA is for, not by your office: one office may have PPAs in several sectors. It decides which sector sheet the row prints on, and its item number. A heading has no sector; it prints over the rows beneath it.'],
            ['Category', 'Yes', 'Personal Services, MOOE or Development PPA. A Development PPA must also have a Project Profile before it can be approved.'],
            ['AIP Ref. Code', 'No', 'Column (1).'],
            ['Program / Project / Activity', 'Yes', 'Column (2). Also the Project Title on a Project Profile.'],
            ['Implementing Office', 'Yes', 'Column (3).'],
            ['Start Date / Completion Date', 'Yes', 'Columns (4) and (5).'],
            ['Expected Outputs', 'Yes', 'Column (6).'],
            ['Funding Source', 'Yes', 'Column (7). On a statutory fund document it starts as the fund’s name, e.g. “20% CDF”; you may change it (e.g. “20% CDF / LGU counterpart”).'],
            ['Personal Services, MOOE, Financial Expenses, Capital Outlay', 'At least one amount', 'In pesos, to the centavo. Leave the rest at 0.00. The total is calculated.'],
          ]}
        />
        <Callout kind="note" title="Amounts are in pesos">
          <p>Type ₱1,250,000.00 as <Kbd>1250000</Kbd>. The old workbook&apos;s “In Thousand Pesos”
            caption was wrong; TRACKS prints “(In Pesos)”.</p>
        </Callout>
        <P>Choose <Ui>Save changes</Ui> to keep an edit. If the form refuses, the message sits next to
          the field that needs attention.</P>
      </ManualSection>

      <ManualSection id="aip-editing" title="Editing, deleting and who may" audience={[DEPT, HEAD, CPSO]}>
        <P>Open the row menu and choose <Ui>Edit row</Ui> or <Ui>Delete</Ui>. Whether they are offered
          depends on who you are and where the document is:</P>
        <RefTable
          caption="Who may edit a row"
          head={['Person', 'May edit and delete']}
          rows={[
            [DEPT, 'Until they submit it to the head, and again if it is returned: the rows they wrote, and rows with no author on record (those encoded before authorship was tracked).'],
            [HEAD, 'Any row of their own office, once its encoder has submitted it.'],
            ['City Planning', 'Edit any office’s figures, on the submission or on the Consolidated AIP, until the programme goes to the LDC. Adding and deleting rows stays on the submission screen.'],
            ['Budget, Accounting, BAC, Viewer', 'Nothing.'],
          ]}
        />
        <Callout kind="warning" title="An approved row is frozen">
          <p>Once a row is approved — by your head or by City Planning — nobody in the office can
            edit or delete it. The approval has to be withdrawn first, which is recorded. Ask whoever
            approved it.</p>
        </Callout>
        <P>Deleting leaves no gap in the numbering: the item numbers below close up automatically.</P>
        <P>A PPA that already has procurement lines in a PPMP cannot be deleted; see
          <a className="underline" href="#faq"> Troubleshooting</a>.</P>
      </ManualSection>

      <ManualSection id="aip-profile" title="The Project Profile" audience={[DEPT, HEAD, CPSO]}>
        <P>
          Every <strong>Development PPA</strong> carries a Project Profile — the City Planning
          Office&apos;s one-page form. It replaces the WFP or PPMP an office would otherwise attach.
          Personal Services and MOOE rows do not need one.
        </P>
        <Steps>
          <Step>Open the row menu of a Development PPA and choose <Ui>Project profile</Ui> (or
            <Ui>View project profile</Ui> if you cannot edit it).</Step>
          <Step>Fill in the location (<Ui>Purok</Ui> is optional, <Ui>Barangay</Ui> is required) and
            the text sections: <Ui>Project Objectives</Ui>, <Ui>Target Beneficiaries</Ui>,
            <Ui>Outcomes</Ui>, <Ui>Justifications</Ui>, <Ui>Alignment to SDG, LGC and Smart City Roadmap</Ui> and
            <Ui>Proof of Implementation Readiness</Ui>.</Step>
          <Step>Under components, list what the project is made of with its cost in each of the
            three years. Use <Ui>Add component</Ui> for more. Year 1 is the AIP&apos;s own year.</Step>
          <Step>Choose <Ui>Save profile</Ui>. You may save it half done and come back later.</Step>
        </Steps>
        <P>
          The profile is <strong>complete</strong> when every required field is filled and at least
          one component has money in it. Until then the grid lists what is missing (<Ui>Not filled
          in</Ui>), and the row <strong>cannot be approved</strong> at either stage, and the document
          cannot be submitted or accepted. Returning an incomplete row is allowed.
        </P>
        <Callout kind="note">
          <p>The first-year figure is shown beside the PPA&apos;s AIP amount for comparison; it is
            not forced to match.</p>
        </Callout>
        <P>To print, choose <Ui>Print project profiles</Ui> on the document (one landscape page per
          Development PPA), or <Ui>Print</Ui> inside a single profile. An incomplete profile prints
          with an INCOMPLETE note.</P>
      </ManualSection>

      <ManualSection id="aip-dept-review" title="The head’s review and submitting" audience={[HEAD]}>
        <P>The head signs for every line, not just the folder. Each row has to be approved before
          the document can go to City Planning.</P>
        <Steps>
          <Step>Open your office&apos;s draft. The Review column shows each row as <Ui>Not yet
            checked</Ui>, <Ui>Approved</Ui> or <Ui>For revision</Ui>.</Step>
          <Step>For each row, open the row menu and choose <Ui>Approve</Ui> or
            <Ui>Return for revision</Ui>. Approving may carry a remark (e.g. “checked against the
            PPMP”); returning needs a reason, which the encoder sees.</Step>
          <Step>To decide on several at once, tick the box beside each row, or the box at the top for
            every row on screen, then choose <Ui>Approve selected</Ui> or <Ui>Return for
            revision</Ui>. One reason covers all the rows you return, approved ones included.
            Filter by encoder or by review status first to narrow the list; rows a filter hides are
            left alone. A row already returned has no box, and a Development PPA whose Project
            Profile is incomplete can be returned but not approved.</Step>
          <Step>To take back an approval, choose <Ui>Approve again</Ui> or <Ui>Return for revision</Ui>
            on the approved row. Every decision is kept in order; nothing is overwritten.</Step>
          <Step>When every row is approved, choose <Ui>Submit to Planning Office</Ui> and confirm. Until then the
            button is unavailable and the page says <em>“Submitting opens once nothing is left
            waiting.”</em></Step>
        </Steps>
        <Callout kind="warning" title="After submitting, the office can edit nothing">
          <p>The document is now <Ui>Submitted</Ui>. Only City Planning can return items, or the whole AIP, to your office.</p>
        </Callout>
      </ManualSection>

      <ManualSection id="aip-planning-review" title="City Planning’s review" audience={[CPSO, ADMIN]}>
        <P>Submitting starts a fresh reading: the head&apos;s approval is not City Planning&apos;s, so every
          row reads <Ui>Not yet checked</Ui> again for you.</P>
        <Steps>
          <Step>Open <Ui>Submissions</Ui>. To read one sector across every office, choose it under
            <Ui> Sector</Ui>. Then open a submitted document.</Step>
          <Step>For each row, choose <Ui>Approve</Ui> or <Ui>Return for revision</Ui> from its row menu.
            Returning needs a reason. To decide on several at once, tick their boxes, or the box at
            the top for every row on screen, then choose <Ui>Approve selected</Ui> or <Ui>Return for
            revision</Ui>. A row still with the office for correction has no box.</Step>
          <Step>If you returned anything, the document goes to <Ui>Returned for correction</Ui>, and
            only the returned rows open for the office. Three returned items out of 200 do not
            reopen the other 197.</Step>
          <Step>When every row is approved, choose <Ui>Accept</Ui> and confirm. Until then the page says
            <em> “Accepting opens once every row has been read.”</em> Accepting freezes the rows and
            brings them into the Consolidated AIP.</Step>
        </Steps>
        <H3>Returning a whole AIP to the office</H3>
        <P>
          <Ui>Return AIP to office</Ui> hands the whole document back to the office as a <Ui>Draft</Ui>. It needs a
          reason, which the office sees at the top of the AIP until it submits again. Nothing already reviewed is erased: the head resubmits
          without re-reading rows they already passed, and you read it afresh afterwards. Use it when
          a returned item is not enough — for instance when rows need adding.
        </P>
      </ManualSection>

      <ManualSection id="aip-returns" title="Correcting returned items" audience={[DEPT, HEAD]}>
        <Steps>
          <Step>Open the document. A notice at the top reads <em>“City Planning returned N items”</em>
            and lists each one with its reason.</Step>
          <Step>Correct each returned row with <Ui>Edit row</Ui>. Only these rows can be edited.</Step>
          <Step>Choose <Ui>Mark corrected</Ui> beside each item once it is fixed.</Step>
          <Step>The head approves the corrected rows and resubmits with <Ui>Submit to Planning Office</Ui>.</Step>
        </Steps>
      </ManualSection>

      <ManualSection id="aip-forgot" title="If you forgot something after submitting" audience={[DEPT, HEAD]}>
        <P>What to do depends on how far the PPA has gone.</P>
        <RefTable
          caption="How to change a PPA after submitting it"
          head={['Where it is now', 'What to do']}
          rows={[
            ['With the head, not yet approved', <>Choose <Ui>Take back from the head</Ui> in its row menu, edit it and submit again. <Ui>Take back</Ui> at the top takes back all your undecided rows at once.</>],
            ['Approved by the head, AIP not yet sent to City Planning', <>Ask the head to choose <Ui>Return for revision</Ui> in its row menu and give a reason. Then edit it and submit again.</>],
            ['AIP sent to City Planning', 'Ask City Planning to return that row. Only that row opens for editing. They can also correct it themselves.'],
            ['AIP accepted', <>City Planning can correct it, or choose <Ui>Return AIP to office</Ui> to send the whole AIP back to draft. The head then returns the row so you can edit it.</>],
            ['Programme finalised', <>Nobody can edit it, unless the planning administrator first sets the programme status back to <Ui>Open for submissions</Ui> or <Ui>Consolidating</Ui>.</>],
          ]}
        />
        <P>If you forgot a whole PPA and the AIP is still a draft, take nothing back: add the PPA and
          choose <Ui>Submit to Department Head</Ui> again. Once the AIP is with City Planning, they
          must choose <Ui>Return AIP to office</Ui> before anyone in the office can add one.</P>
      </ManualSection>

      <ManualSection id="aip-lock" title="When a document is locked">
        <RefTable
          caption="What the office may edit at each status"
          head={['Document status', 'The office may']}
          rows={[
            [<Ui key="d">Draft</Ui>, 'Edit everything not yet approved; add and remove rows.'],
            [<Ui key="s">Submitted</Ui>, 'Nothing.'],
            [<Ui key="r">Returned for correction</Ui>, 'Edit only the returned items. No rows may be added.'],
            [<Ui key="a">Accepted</Ui>, 'Nothing.'],
            ['Any status', 'Never edit an approved row until the approval is withdrawn.'],
          ]}
        />
        <P>City Planning may correct figures at any document status while the period is
          <Ui> Open for submissions</Ui> or <Ui>Consolidating</Ui>. Once the programme is finalised
          and goes to the LDC, <strong>nobody</strong> edits — City Planning included.</P>
      </ManualSection>

      <ManualSection id="aip-history" title="A row’s history">
        <P>
          Every change to every row is recorded automatically — who, when, in what capacity, from
          what, to what. Open the row menu and choose <Ui>History</Ui>.
        </P>
        <Bullets>
          <li>Everyone with access can read any row&apos;s history, so an office can always see who
            changed its figure.</li>
          <li>The history cannot be edited or deleted by anybody, the Administrator included.</li>
          <li>A row that only moved because another was inserted above it reads <em>“Moved in the
            document”</em>.</li>
          <li>Entries made before the role was recorded say so rather than guess.</li>
        </Bullets>
      </ManualSection>

      <ManualSection id="aip-timeline" title="An AIP’s timeline" audience={[HEAD, CPSO, ADMIN]}>
        <P>
          Choose <Ui>View timeline</Ui> beside the status at the top of an AIP to see what has happened to it, newest
          first: when it was started, submitted, returned and accepted, who did each, and the reason
          given for a return. Rows approved or returned together are one entry.
        </P>
        <Bullets>
          <li>The annual AIP also shows when the consolidated programme went to the LDC, the Mayor and
            the Council.</li>
          <li>While an AIP is a draft, City Planning does not see decisions made on its rows.</li>
          <li>What changed inside one row is in that row&apos;s <Ui>History</Ui>.</li>
        </Bullets>
      </ManualSection>

      <ManualSection id="aip-supplemental" title="Supplemental AIPs" audience={[DEPT, HEAD]}>
        <P>A supplemental AIP <strong>only adds new PPAs</strong>. It never changes a row of the
          annual AIP. Start one from <Ui>Start a document</Ui>; it is encoded, reviewed, submitted
          and accepted exactly like the annual one, and is shown beside it, never merged into it.</P>
        <P>City Planning consolidates the year&apos;s supplementals as their own document on the
          Consolidated AIP.</P>
      </ManualSection>

      <ManualSection id="aip-statutory" title="Statutory funds" audience={[DEPT, HEAD, ADMIN]}>
        <P>
          The <strong>20% CDF, 5% CDRRMF, 5% GAD and 1% LCPC</strong> are separate documents with
          their own PPA rows, filed beside the annual programme. They follow the same encoding,
          review and submission steps.
        </P>
        <Bullets>
          <li>Only offices the Administrator has listed against a fund can start it.</li>
          <li>Statutory money is <strong>not</strong> in the AIP&apos;s GRAND TOTAL; the combined
            figure is shown beside the programme.</li>
          <li>Each fund shows its <strong>base, ceiling</strong> (base × percentage),
            <strong> programmed</strong> and <strong>remaining</strong>. An overage is reported
            (<Ui>Over the ceiling by</Ui>) but never blocks encoding.</li>
          <li>A fund does not hold up finalising the annual AIP.</li>
          <li>A project encoded both in a fund and in the annual AIP is two separate rows; TRACKS
            does not link them.</li>
        </Bullets>
        <H3>Stating the base (Administrator)</H3>
        <Steps>
          <Step>Open <Ui>Consolidated AIP</Ui> and pick the fund.</Step>
          <Step>Choose <Ui>State the base</Ui> (or <Ui>Change the base</Ui>) and enter the
            year&apos;s base amount. Until a base is stated the ceiling shows a dash.</Step>
        </Steps>
        <P>A fund exports as one worksheet with its sector bands and no SUMMARY sheet.</P>
      </ManualSection>

      <ManualSection id="aip-export" title="Exporting and printing">
        <Bullets>
          <li><Ui>Export to Excel</Ui> on a document downloads that office&apos;s AIP on the official
            form: title block, numbered header (1)–(15), sector and office bands, headings, subtotals. There is
            one sheet for each sector the office has PPAs in.</li>
          <li>On the Consolidated AIP, the export gives every sector sheet plus the SUMMARY sheet.</li>
          <li>Every figure is a number, not a formula, so the workbook cannot decay into
            <Kbd>#REF!</Kbd>.</li>
          <li>The review, category and “Encoded by” columns and row history are never printed.</li>
          <li>When a filter is on, the export follows the same rows the screen shows.</li>
        </Bullets>
      </ManualSection>

      {/* ------------------------------------------------------------------ */}
      <ManualPart id="part-consolidation" number={3} title="Consolidation and approval"
        intro="How City Planning assembles the city's programme and sends it through the LDC, the Mayor and the Council." />

      <ManualSection id="cons-view" title="The Consolidated AIP" audience={[CPSO, ADMIN, BUDGET, ACCT, BAC, 'Viewer']}>
        <P>The whole city&apos;s programme on one grid, banded by sector and office, with the
          GRAND TOTAL.</P>
        <Bullets>
          <li>Use the <strong>sector filter</strong> to read one sector&apos;s PPAs from every office.</li>
          <li>Choose which document to read: the <strong>annual</strong> programme, the year&apos;s
            <strong> supplementals</strong>, or a <strong>statutory fund</strong>.</li>
          <li>City Planning can <Ui>Edit row</Ui> directly here; each row follows its own
            document&apos;s lock. Adding and deleting rows is done on the office&apos;s submission.</li>
          <li><Ui>History</Ui> is on every row here too.</li>
          <li>Budget, Accounting, BAC and viewers read it without edit controls.</li>
        </Bullets>
      </ManualSection>

      <ManualSection id="cons-finalise" title="Finalising the programme" audience={[ADMIN]}>
        <P>Finalising is the Administrator&apos;s one signature on the whole annual programme.</P>
        <Steps>
          <Step>Open <Ui>Consolidated AIP</Ui> on the annual programme. The finalise panel lists
            what is still outstanding.</Step>
          <Step>Resolve everything it lists: every office must have submitted, and no row may be
            unread or returned. Statutory documents still outstanding are counted but do not block.</Step>
          <Step>Choose <Ui>Finalise and lock</Ui> and confirm. Every submitted department AIP is
            accepted and the period moves to <Ui>With the LDC</Ui> in one step.</Step>
        </Steps>
        <Callout kind="warning" title="After finalising, nobody edits">
          <p>From here on the programme is fixed, City Planning included. Paper coming back from the
            LDC is recorded in the paper trail; see below.</p>
        </Callout>
      </ManualSection>

      <ManualSection id="cons-paper" title="Tracking the paper: LDC, Mayor, Council" audience={[ADMIN]}>
        <P>
          Where the printed programme is — <Ui>With the LDC</Ui>, <Ui>With the Mayor&apos;s Office</Ui>,
          <Ui>With the City Council</Ui>, <Ui>Approved</Ui>, <Ui>Closed</Ui> — is set on the Consolidated
          AIP page. Everyone else sees it as a badge.
        </P>
        <Steps>
          <Step>Use the period status control to move the programme along. It works in both
            directions, because paper comes back as well as goes out. Every move is audited.</Step>
          <Step>When a body acts on it, choose <Ui>Record what came back</Ui> in the <Ui>Paper trail</Ui>.
            Fill in the <Ui>Body</Ui>, <Ui>What they did</Ui>, the <Ui>Date on the paper</Ui>, the
            <Ui> Resolution / ordinance no.</Ui>, <Ui>Remarks</Ui> and attach a <Ui>Scan</Ui>.</Step>
        </Steps>
      </ManualSection>

      {/* ------------------------------------------------------------------ */}
      <ManualPart id="part-reports" number={4} title="Dashboard and presentation"
        intro="Reading the programme at a glance, and presenting it to the Mayor, the LDC and the Council." />

      <ManualSection id="dashboard" title="The dashboard">
        <P>The first screen after signing in: where the year stands, at a glance. It opens on the
          current programme year, and its figures are the
          same ones the Consolidated AIP and the printed workbook show.</P>
        <RefTable
          caption="Dashboard panels"
          head={['Panel', 'What it shows']}
          rows={[
            ['Quick actions', 'Buttons to the screens your role uses most — e.g. Open our AIP, Review submissions, Budget & Obligations.'],
            ['Headline tiles', 'Programmed (compact, with the exact peso figure beneath), offices submitted or your AIP’s status, Obligated and Disbursed with their rate against the allotment.'],
            ['Execution this year', 'A line chart of cumulative obligation and disbursement, January to December. The gap between the lines is money committed but not yet paid. Hover a month for its figures, or open “Show the figures as a table”.'],
            ['From programme to payment', 'Programmed → Allotted → Obligated → Disbursed as bars against the programme, with each rate, and the weighted physical progress.'],
            ['Review pipeline', 'How many PPAs stand at each review stage. Amber bars are rows sent back for revision.'],
            ['By expense class', 'How the total splits into PS, MOOE, FE and CO, and how much is new or continuing.'],
            ['Needs attention', 'Counts of what is waiting on somebody — returned items, offices not started, PPAs with no funding source, accepted PPAs with no allotment, missing progress reports, funds over their ceiling. Each links to where it is fixed.'],
            ['Investment by sector / Largest offices', 'Rankings of the annual programme. City-wide roles only.'],
            ['Largest PPAs', 'The biggest commitments, with their stage and obligation rate. Click one to open its ledger.'],
            ['Submissions by office / Your documents', 'Every office’s annual AIP status (city-wide roles), or your own office’s documents (department accounts).'],
          ]}
        />
        <Callout kind="note" title="Department accounts see their own office only">
          <p>Every figure on a department account&apos;s dashboard is that office&apos;s own programme, and
            the page says so under the title. The city-wide panels are not shown.</p>
        </Callout>
        <P>The dashboard is not the AIP Presentation. To present the programme, use the link at the
          foot of the dashboard, or <Ui>AIP Presentation</Ui> in the sidebar.</P>
      </ManualSection>

      <ManualSection id="deck" title="The AIP Presentation" audience={[CPSO, ADMIN, BUDGET, ACCT, BAC, 'Viewer']}>
        <P>Twelve reports laid out for a projector, all calculated from the same snapshot of the
          programme:</P>
        <RefTable
          caption="The twelve reports"
          head={['Report', 'What it shows']}
          rows={[
            ['Executive Summary', 'The programme at a glance, with the year’s obligation and disbursement curve.'],
            ['Investment by Sector', 'What each sector carries.'],
            ['Investment by Office', 'What each department has programmed.'],
            ['Investment by Barangay', 'Read from the wording of each PPA. Rows naming several barangays, or none, are shown in their own buckets.'],
            ['Funding Sources', 'Column (7), as the offices wrote it.'],
            ['Programme against Recorded Resources', 'Against the NTA and statutory bases the Administrator entered — nothing else.'],
            ['Status and Review Pipeline', 'Where every line has got to.'],
            ['Execution and Monitoring', 'Allotment, obligation, disbursement and physical progress.'],
            ['Multi-Year Trends', 'Every programme year on record.'],
            ['Investment Portfolio', 'Where the money is concentrated.'],
            ['Mayor’s Project Portfolio', 'The major projects, largest first.'],
            ['Decision Summary', 'What the figures say, counted from the database.'],
          ]}
        />
        <H3>Drilling down</H3>
        <P>Filter by sector, office, funding source, barangay or status. Every slide then
          recalculates over the matching rows and is captioned as filtered.</P>
        <Callout kind="note" title="Physical progress that was never reported">
          <p>is shown as its own state, never as 0%, and is left out of averages. The slide says how
            much of the programme the average speaks for.</p>
        </Callout>
      </ManualSection>

      <ManualSection id="deck-present" title="Presenting and printing slides" audience={[CPSO, ADMIN]}>
        <Steps>
          <Step>Set up the deck you want — year, document, filters — on <Ui>AIP Presentation</Ui>.</Step>
          <Step>Choose <Ui>Presentation mode</Ui>. The application disappears and only the slide
            remains, full screen.</Step>
          <Step>Move between slides with <Kbd>←</Kbd> <Kbd>→</Kbd> or <Kbd>Page Up</Kbd>
            <Kbd>Page Down</Kbd> — a presentation clicker sends these. Choose <Ui>Back</Ui> to
            return.</Step>
        </Steps>
        <P><Ui>Print all slides</Ui> prints every report as a landscape page. A link to a single
          slide can be copied from the address bar and sent.</P>
      </ManualSection>

      {/* ------------------------------------------------------------------ */}
      <ManualPart id="part-ppmp" number={5} title="Procurement planning (PPMP)"
        intro="Once the AIP is approved, each office states what it will buy under its approved PPAs." />

      <ManualSection id="ppmp-overview" title="How the PPMP fits in">
        <P>Each AIP document — annual, supplemental or statutory — gets one Project Procurement
          Management Plan. Its lines stand under the document&apos;s approved PPAs and print on the
          GPPB form (NGPA PPMP, August 2025).</P>
        <Flow stages={[
          { title: 'Encoding opened', who: 'City Planning Administrator' },
          { title: 'Encode lines under approved PPAs', who: 'Encoders, head' },
          { title: 'Approve every line; Submit to BAC', who: 'Department Head' },
          { title: 'Read lines; approve or return', who: 'BAC Secretariat' },
          { title: 'Send back, or Issue', who: 'BAC Secretariat' },
          { title: 'Start update for the next version', who: 'Department Head' },
        ]} />
        <P>A PPA with no lines is fine — many PPAs procure nothing.</P>
      </ManualSection>

      <ManualSection id="ppmp-open" title="Opening PPMP encoding" audience={[ADMIN]}>
        <P>Encoding can be opened only on an <Ui>Accepted</Ui> AIP whose period is <Ui>Approved</Ui> or
          <Ui> Closed</Ui>. Open <Ui>PPMP</Ui>, find the document and use its
          open control.</P>
        <Callout kind="warning" title="Returning an AIP to the office freezes its plan">
          <p>If the AIP is returned to the office, its PPMP can be neither edited, submitted nor issued until the
            AIP is accepted again. Issued versions stand. The plan says why it is frozen.</p>
        </Callout>
      </ManualSection>

      <ManualSection id="ppmp-lines" title="Encoding procurement lines" audience={[DEPT, HEAD]}>
        <Steps>
          <Step>Open <Ui>PPMP</Ui> and choose your document. Lines are grouped under each approved
            PPA, with the PPA&apos;s reference code and description as a caption.</Step>
          <Step>Add a line from the row menu with <Ui>Add line above</Ui> or <Ui>Add line below</Ui>.</Step>
          <Step>Fill in the line and choose <Ui>Add line</Ui>.</Step>
        </Steps>
        <RefTable
          caption="PPMP line fields"
          head={['Field', 'Notes']}
          rows={[
            ['General description', 'What is being procured.'],
            ['Type of project', 'Goods, Goods (General Support Services), Infrastructure or Consulting Services.'],
            ['Lot', 'e.g. “Lot 1”. Several lines may share a lot; each prints as its own row.'],
            ['Quantity, Unit of measure, Size', 'Quantity and size, column 3 of the form.'],
            ['Unit cost', 'On screen only. Estimated budget = quantity × unit cost, rounded to the centavo.'],
            ['Mode of procurement', 'From the list maintained in Settings.'],
            ['Pre-procurement conference', 'Yes or no.'],
            ['Start / End of procurement, Delivery from / to', 'The schedule.'],
            ['Source of funds', 'As on the form.'],
            ['Market Scoping Checklist attached, Other documents', 'Supporting documents, one per line.'],
            ['Remarks', 'In an update, the basis of the change from the previous PPMP (required for a changed line).'],
          ]}
        />
        <P>The same authorship rule as the AIP applies: encoders edit their own lines, the head
          edits any.</P>
      </ManualSection>

      <ManualSection id="ppmp-review" title="Review, submission and issue" audience={[HEAD, BAC]}>
        <H3>The head</H3>
        <Steps>
          <Step>Approve each line from its row menu, or return it to the encoder with a reason.
            <Ui>Withdraw approval</Ui> unfreezes a line you approved.</Step>
          <Step>Choose <Ui>Submit to BAC</Ui>. The plan becomes <Ui>Submitted to BAC</Ui> and is stamped
            <strong> Indicative</strong> or <strong>Final</strong> (see the next section).</Step>
          <Step>Need it back before the BAC acts? Choose <Ui>Recall plan</Ui> and give a reason.</Step>
        </Steps>
        <H3>The BAC Secretariat</H3>
        <Steps>
          <Step>Open <Ui>Consolidated PPMP</Ui> and filter <Ui>Awaiting BAC review</Ui>. Every submitted
            plan is in this queue until it is issued or sent back.</Step>
          <Step>Read the plan to the end, approving or returning each line. Returning a line does not
            send the plan back by itself.</Step>
          <Step>If any line is returned, choose <Ui>Send back</Ui> once. The office corrects only the
            returned lines (it may also delete them) and resubmits. Several faults cost one cycle.</Step>
          <Step>When everything is in order, choose <Ui>Issue</Ui>. The issued version is saved
            exactly as it stands and can be reprinted unchanged at any time.</Step>
        </Steps>
        <Callout kind="note">
          <p>Submission and issue are refused if a line is incomplete or a PPA is over its limit; the
            message names the line numbers and amounts as printed on the form.</p>
        </Callout>
      </ManualSection>

      <ManualSection id="ppmp-update" title="Updates, versions and the Final PPMP" audience={[HEAD, BAC]}>
        <Bullets>
          <li>Each issued plan has a <strong>PPMP number</strong>, starting at 1. Sending back and
            resubmitting keeps the number.</li>
          <li>The box <strong>Indicative</strong> or <strong>Final</strong> is set at submission:
            Final if an appropriation ordinance is linked to the plan at that moment, otherwise
            Indicative.</li>
          <li>To change an issued plan, the head chooses <Ui>Start update</Ui>. That takes the next
            number. Lines keep their approvals, so an update of 3 lines in 200 needs only those 3
            read again — and each changed line needs its basis of change in Remarks.</li>
          <li><Ui>Issued versions</Ui> lists every issued version; each reprints exactly as issued.</li>
        </Bullets>
      </ManualSection>

      <ManualSection id="ppmp-limits" title="Limits and the enacted budget" audience={[BUDGET, ADMIN, HEAD]}>
        <P>A PPA&apos;s procurement may not exceed its <strong>MOOE + Capital Outlay</strong>.
          Personal Services and Financial Expenses are not procured. Each plan shows its
          <Ui> Estimated budget</Ui> or <Ui>Authorized budgetary allocation</Ui> per PPA.</P>
        <Bullets>
          <li>Before an ordinance, the limit is the AIP amount.</li>
          <li>Once an ordinance is linked, a draft is held to the enacted figure, because its next
            submission will be Final.</li>
          <li>An overage is shown while encoding and refused at submission and issue.</li>
          <li>An issued plan that a later change puts over its limit is not rewritten; it warns, and
            the next submission has to resolve it.</li>
        </Bullets>
        <H3>Recording an ordinance (Budget, Administrator)</H3>
        <Steps>
          <Step>Open <Ui>Enacted budget</Ui> and choose <Ui>Record ordinance</Ui>: the
            <Ui> Ordinance number</Ui>, <Ui>Date enacted</Ui> and <Ui>Remarks</Ui>.</Step>
          <Step>Under <Ui>Set a limit</Ui>, <Ui>Search approved PPAs</Ui>, enter the
            <Ui> New limit (pesos)</Ui> and the <Ui>Reason</Ui>, and choose <Ui>Save limit</Ui>.
            Limits are never edited — a new one is recorded instead.</Step>
          <Step>Choose <Ui>Link plans</Ui> to say which plans the ordinance covers. A plan holds one link.</Step>
        </Steps>
        <Callout kind="note" title="The printed AIP does not change">
          <p>An enacted limit stands beside the AIP; the approved programme keeps showing what the
            Council approved. “Latest enacted limit” on this screen is period-wide; each plan is held
            to what stood at its own linked ordinance.</p>
        </Callout>
      </ManualSection>

      <ManualSection id="ppmp-consolidated" title="The Consolidated PPMP" audience={[BAC, CPSO, ADMIN, BUDGET, ACCT, 'Viewer']}>
        <P><Ui>Consolidated PPMP</Ui> (PPMP — all offices) lists every plan of the year, banded by
          office, with totals. It is read-only and doubles as the BAC&apos;s queue. Filter by
          <Ui> Awaiting BAC review</Ui> to see what is waiting; the number of unread lines is shown
          beside each plan.</P>
        <P><Ui>Export to Excel</Ui> on a plan prints the GPPB form, one landscape sheet. A plan not
          yet issued prints with a DRAFT note. Signature blocks print the office name, not a position.</P>
      </ManualSection>

      {/* ------------------------------------------------------------------ */}
      <ManualPart id="part-execution" number={6} title="Budget execution and monitoring"
        intro="Recording the money against each PPA, and reading how the programme is being carried out." />

      <ManualSection id="budget-worklist" title="Budget & Obligations" audience={[BUDGET, ACCT]}>
        <P>A single worklist of every PPA across every document, each marked with the one thing
          outstanding on it, banded by office with subtotals.</P>
        <RefTable
          caption="Worklist stages"
          head={['Filter', 'Meaning']}
          rows={[
            [<Ui key="1">Needs allotment</Ui>, 'Nothing allotted yet.'],
            [<Ui key="2">Needs obligation</Ui>, 'Allotted, with an unobligated balance.'],
            [<Ui key="3">Needs disbursement</Ui>, 'Obligated, not fully paid.'],
            [<Ui key="4">Settled</Ui>, 'Nothing outstanding.'],
          ]}
        />
        <P>Click a PPA to open its ledger.</P>
      </ManualSection>

      <ManualSection id="budget-ledger" title="Recording allotments, obligations and payments" audience={[BUDGET, ACCT]}>
        <P>The ledger shows <Ui>Programmed</Ui>, <Ui>Allotted</Ui>, <Ui>Obligated</Ui> and
          <Ui> Disbursed</Ui>, with every entry under <Ui>Allotments</Ui>, <Ui>Obligations</Ui> and
          <Ui> Disbursements</Ui>.</P>
        <RefTable
          caption="Ledger entries"
          head={['Action', 'Who', 'Fields']}
          rows={[
            [<Ui key="a">Record allotment</Ui>, BUDGET, 'Date, Amount, Reference no., Remarks.'],
            [<Ui key="o">Record obligation</Ui>, BUDGET, 'Date, Amount, OBR no., Payee, Particulars.'],
            [<Ui key="d">Record disbursement</Ui>, ACCT, 'Date, Amount, DV no., Check / ADA no., Against obligation, Payee, Particulars. A payment left “Not linked to an OBR” still counts toward the total but cannot be matched to an obligation.'],
          ]}
        />
        <Callout kind="note" title="When allotments open">
          <p>An allotment can be recorded only when the year&apos;s AIP is <Ui>Approved</Ui> and City
            Planning has accepted the document the PPA is in. Until then the <Ui>Allotments</Ui> tab
            says which of the two is missing. Allotments already recorded stay as they are.</p>
        </Callout>
        <Callout kind="tip">
          <p>Money is entered here only. The Monitoring screen shows the same ledger without the
            record buttons, so nobody edits a report by accident.</p>
        </Callout>
      </ManualSection>

      <ManualSection id="monitoring" title="Monitoring">
        <P>The AIP&apos;s own layout with execution columns added: Allotment, Obligated, Disbursed,
          Unobligated, utilisation % and Physical %.</P>
        <Bullets>
          <li>Tabs choose the document: <Ui>Annual</Ui> and each fund your office has filed.
            Department accounts see their own office only.</li>
          <li>Utilisation is measured against the <strong>allotment</strong>, not the programmed
            amount. Where nothing is allotted it shows a dash, not 0%.</li>
          <li>Each office band closes with its subtotal; Physical % is left blank on subtotals,
            never averaged.</li>
        </Bullets>
      </ManualSection>

      <ManualSection id="progress" title="Reporting physical progress" audience={[DEPT, HEAD]}>
        <Steps>
          <Step>Open <Ui>Monitoring</Ui> and click the PPA.</Step>
          <Step>Choose <Ui>Report progress</Ui>, enter the <Ui>Percent complete</Ui>, the
            <Ui> As of date</Ui> and any <Ui>Remarks</Ui>.</Step>
          <Step>To attach photos, choose <Ui>Add photos</Ui>. You may pick several at once, up to 10,
            and write a caption for each. Photos and captions are both optional.</Step>
          <Step>Choose <Ui>Record</Ui>.</Step>
        </Steps>
        <P>Click a photo in the list to open it, and use the arrows to move through that report&apos;s
          photos. <Ui>Remove photo</Ui> takes one off for good. Reporting the same date again
          corrects that report and adds any new photos to it.</P>
        <P>Progress never reported stays “not reported”, which is different from 0%.</P>
      </ManualSection>

      {/* ------------------------------------------------------------------ */}
      <ManualPart id="part-admin" number={7} title="Administration"
        intro="Settings is the City Planning Administrator's. Each tab is described below." />

      <ManualSection id="settings-reference" title="Reference data" audience={[ADMIN]}>
        <RefTable
          caption="Reference data tabs"
          head={['Tab', 'What it holds']}
          rows={[
            ['Sectors', 'The sectors of the form, with the band row text and the worksheet tab name. Add sector / Edit sector; deactivate rather than delete.'],
            ['Departments', 'Each office, its code and its order on the printed form. An office has no sector; each PPA states its own. Add department / Edit department.'],
          ]}
        />
      </ManualSection>

      <ManualSection id="settings-periods" title="AIP periods" audience={[ADMIN]}>
        <P>One period per programme year. <Ui>Add period</Ui> creates a year; <Ui>Edit AIP period</Ui>
          changes it: <Ui>Year</Ui>, <Ui>Title</Ui>, <Ui>Draft label</Ui> and the <Ui>National Tax Allotment</Ui> the presentation compares the programme against.</P>
        <P>The period&apos;s <strong>status</strong> is shown here but changed on the Consolidated AIP
          page (see <a className="underline" href="#cons-paper">Tracking the paper</a>).</P>
      </ManualSection>

      <ManualSection id="settings-funds" title="Statutory funds and procurement modes" audience={[ADMIN]}>
        <Bullets>
          <li><strong>Statutory funds</strong> — <Ui>Add fund</Ui> / <Ui>Edit fund</Ui>: code, printed
            worksheet name, percentage, and <Ui>Filed by</Ui> — the offices that may file it. Removing an
            office stops it starting a new document; it never touches one already filed.</li>
          <li><strong>Procurement modes</strong> — <Ui>Add mode</Ui> / <Ui>Edit mode</Ui>: the list
            offered on a PPMP line. Deactivate a mode rather than delete it.</li>
        </Bullets>
      </ManualSection>

      <ManualSection id="settings-access" title="Access: inviting and managing people" audience={[ADMIN]}>
        <H3>Inviting someone new</H3>
        <Steps>
          <Step>Open <Ui>Settings</Ui> → <Ui>Access</Ui> and choose <Ui>Invite someone</Ui>.</Step>
          <Step>Enter their Google email address and name, the <Ui>Role</Ui> and — for a department
            role — the <Ui>Department</Ui>.</Step>
          <Step>Choose <Ui>Send invitation</Ui>. It appears under <Ui>Pending invitations</Ui> until
            they sign in for the first time.</Step>
        </Steps>
        <H3>Giving someone a second office</H3>
        <P>Choose <Ui>Add office</Ui> on their row, pick the department and the <Ui>Role in that office</Ui>.
          (Inviting the address of somebody already signed in does the same.)</P>
        <H3>Changing and removing access</H3>
        <Bullets>
          <li><Ui>Edit access</Ui> changes one row — one role in one office — and leaves their other
            offices alone. You cannot edit your own rows.</li>
          <li>A person holds <strong>either</strong> office roles <strong>or</strong> one city-wide
            role, never both. Somebody who must do both needs a separate account.</li>
          <li>A pending invitation can be <strong>revoked</strong> (kept on record) or
            <strong> deleted</strong>.</li>
          <li>A super administrator has no <Ui>Deactivate</Ui> button: they cannot be switched off here.</li>
          <li>An invitation shown as <strong>superseded</strong> was sent to someone already signed in;
            nothing more is needed.</li>
        </Bullets>
      </ManualSection>

      <ManualSection id="settings-demo" title="Demo mode" audience={[ADMIN]}>
        <P><Ui>Settings</Ui> → <Ui>Demo</Ui> has one switch, on or off. The choice is saved, but it
          does not change anything in TRACKS yet.</P>
      </ManualSection>

      <ManualSection id="settings-act-as" title="Testing as another role" audience={['Super administrator']}>
        <P>A super administrator has two lists at the top of every page: a <strong>role</strong> and
          a <strong>department</strong>.</P>
        <Steps>
          <Step>Choose a role. For Department Encoder or Department Head, choose the department too;
            the other roles are city-wide.</Step>
          <Step>TRACKS then shows and allows exactly what that role can do in that office. A bar under
            the header says who you are testing as.</Step>
          <Step>Choose <Ui>Back to Super Administrator</Ui> when you are done. Closing the browser
            also ends the test.</Step>
        </Steps>
        <Callout kind="warning" title="What you save is real">
          <p>Testing changes what you may do, not where it is saved. Approvals, edits and payments
            are kept, under your own name and the role you were testing as.</p>
        </Callout>
      </ManualSection>

      {/* ------------------------------------------------------------------ */}
      <ManualPart id="part-reference" number={8} title="Reference"
        intro="Statuses, terms and answers to common questions." />

      <ManualSection id="statuses" title="Every status, explained">
        <H3>A row&apos;s review</H3>
        <RefTable caption="Review statuses" head={['Status', 'Meaning']} rows={[
          [<Ui key="p">Not yet checked</Ui>, 'Nobody at this stage has decided on it yet.'],
          [<Ui key="a">Approved</Ui>, 'Approved; frozen until the approval is withdrawn.'],
          [<Ui key="r">For revision</Ui>, 'Returned with a reason; open for correction.'],
        ]} />
        <H3>An AIP document</H3>
        <RefTable caption="AIP statuses" head={['Status', 'Meaning']} rows={[
          [<Ui key="d">Draft</Ui>, 'The office is encoding and reviewing.'],
          [<Ui key="s">Submitted</Ui>, 'With City Planning; locked to the office.'],
          [<Ui key="r">Returned for correction</Ui>, 'Some items are back with the office.'],
          [<Ui key="a">Accepted</Ui>, 'In the Consolidated AIP; frozen.'],
        ]} />
        <H3>The programme year</H3>
        <RefTable caption="Period statuses" head={['Status', 'Meaning']} rows={[
          [<Ui key="1">Open for submissions</Ui>, 'Offices encode and submit.'],
          [<Ui key="2">Consolidating</Ui>, 'City Planning is assembling the programme. Still editable.'],
          [<Ui key="3">With the LDC</Ui>, 'Finalised and with the Local Development Council. Nobody edits.'],
          [<Ui key="4">With the Mayor&apos;s Office</Ui>, 'For the Mayor’s action.'],
          [<Ui key="5">With the City Council</Ui>, 'For the Council’s action.'],
          [<Ui key="6">Approved</Ui>, 'Approved; PPMP encoding can open.'],
          [<Ui key="7">Closed</Ui>, 'The year is over.'],
        ]} />
        <H3>A PPMP</H3>
        <RefTable caption="PPMP statuses" head={['Status', 'Meaning']} rows={[
          [<Ui key="d">Draft</Ui>, 'The office is encoding lines.'],
          [<Ui key="s">Submitted to BAC</Ui>, 'With the BAC Secretariat; the head may recall it.'],
          [<Ui key="r">Returned for correction</Ui>, 'Only the returned lines are open.'],
          [<Ui key="i">Issued</Ui>, 'Issued and saved as a version; the head may start an update.'],
        ]} />
      </ManualSection>

      <ManualSection id="glossary" title="Glossary">
        <RefTable caption="Glossary" head={['Term', 'Meaning']} rows={[
          ['AIP', 'Annual Investment Program — the year’s programme of PPAs.'],
          ['PPA', 'Program, Project or Activity — one line of the AIP.'],
          ['Heading', 'A caption row in column C; carries no number, dates or money.'],
          ['Supplemental AIP', 'A mid-year document that adds new PPAs.'],
          ['PS / MOOE / FE / CO', 'Personal Services, Maintenance and Other Operating Expenses, Financial Expenses, Capital Outlay.'],
          ['Development PPA', 'A PPA that carries a Project Profile.'],
          ['CDF, CDRRMF, GAD, LCPC', 'The 20% Development Fund, 5% Disaster Risk Reduction and Management Fund, 5% Gender and Development, 1% Local Council for the Protection of Children.'],
          ['NTA', 'National Tax Allotment — entered on the AIP period, used by the presentation.'],
          ['LDC', 'Local Development Council.'],
          ['PPMP', 'Project Procurement Management Plan.'],
          ['BAC', 'Bids and Awards Committee.'],
          ['OBR', 'Obligation Request.'],
          ['ADA', 'Advice to Debit Account.'],
          ['Allotment', 'Authority to incur obligations, against a PPA.'],
          ['Obligation', 'A commitment to pay, recorded on an OBR.'],
          ['Disbursement', 'The payment itself.'],
        ]} />
      </ManualSection>

      <ManualSection id="faq" title="Troubleshooting and questions">
        <div className="flex flex-col gap-2">
          <Faq q="I can’t edit a row. Why?">
            <p>One of these is true:</p>
            <Bullets>
              <li>The row is approved — ask whoever approved it to withdraw the approval.</li>
              <li>Someone else wrote it and you are an encoder — ask them or your head.</li>
              <li>You submitted it to your head — take it back if they have not decided yet.</li>
              <li>The document is submitted or accepted, or returned and this row was not returned.</li>
              <li>The programme has gone to the LDC — nobody edits after that.</li>
              <li>You are working as a different office — check the header.</li>
            </Bullets>
          </Faq>
          <Faq q="Rows are missing from a draft.">
            <p>A draft is private. An encoder sees only the rows they wrote, and City Planning, Budget
              and the other offices see none until the department head submits it. The head sees
              a row once its encoder submits it to them.</p>
          </Faq>
          <Faq q="“Submit to Planning Office” is unavailable.">
            <p>Every encoder has to submit their rows, every row has to be approved by the head, and every Development PPA needs a
              complete Project Profile. Look for rows reading “Not yet checked” or “For revision”.</p>
          </Faq>
          <Faq q="“Accept” is unavailable.">
            <p>Some row is still unread or returned. Every row must be approved at the City Planning
              stage.</p>
          </Faq>
          <Faq q="My save was refused with “Switch back to …”.">
            <p>You switched offices in another tab. Switch back to the office named, or reload.</p>
          </Faq>
          <Faq q="I can’t delete a PPA.">
            <p>A PPA with PPMP lines cannot be deleted, and a deletion can only happen on an
              AIP returned to the office, which freezes the plan. The route is: get the row approved and the AIP accepted
              again, recall the plan or start an update, withdraw and delete its lines, have the AIP returned to the
              office,
              then delete the row. A PPA with an enacted limit on record cannot be deleted at all.</p>
          </Faq>
          <Faq q="The dashboard’s total is different from the Consolidated AIP’s.">
            <p>On a department account the dashboard covers your office only; the Consolidated AIP is
              the whole city. The line under the dashboard&apos;s title says whose figures it shows.</p>
          </Faq>
          <Faq q="Why does Monitoring show a dash instead of 0%?">
            <p>A dash means there is nothing to measure against — no allotment, or no progress
              reported. 0% would claim something that is not known.</p>
          </Faq>
          <Faq q="A statutory fund I file is not in “Start a document”.">
            <p>Your office is not listed against it, or you have already filed its annual document.
              Ask the City Planning Administrator.</p>
          </Faq>
          <Faq q="The barangay figures look incomplete.">
            <p>The AIP form records no location, so the barangay report reads names from each PPA&apos;s
              wording. A PPA naming several barangays, or none, is counted separately rather than
              guessed.</p>
          </Faq>
        </div>
      </ManualSection>
    </div>
  )
}
