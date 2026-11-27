import { createRequire } from 'node:module'
import { createElement, type ReactElement } from 'react'
import { describe, expect, it } from 'vitest'
import { ManualContent, OUTLINE, ROLE_START } from '@/components/help/manual-content'
import { ROLE_LABELS } from '@/lib/auth/permissions'

// The contents rail and the "start here" links are lists of anchors kept by
// hand beside the text. A section renamed or removed without them would leave
// a link that scrolls nowhere.
//
// react-dom ships no types here and the project carries no @types/react-dom,
// so the one function used is typed at the require.
const { renderToStaticMarkup } = createRequire(import.meta.url)('react-dom/server') as {
  renderToStaticMarkup: (element: ReactElement) => string
}
const html = renderToStaticMarkup(createElement(ManualContent))
const renderedIds = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]!))
const outlineIds = OUTLINE.flatMap((part) => [part.id, ...part.sections.map((s) => s.id)])

describe('user manual', () => {
  it('renders every part and section the contents list', () => {
    expect(outlineIds.filter((id) => !renderedIds.has(id))).toEqual([])
  })

  it('lists every section it renders', () => {
    const sectionIds = [...html.matchAll(/<section id="([^"]+)"/g)].map((m) => m[1]!)
    const listed = new Set(outlineIds)
    expect(sectionIds.filter((id) => !listed.has(id))).toEqual([])
  })

  it('has no duplicate anchors', () => {
    expect(new Set(outlineIds).size).toBe(outlineIds.length)
  })

  it('gives every role somewhere to start, and every link lands', () => {
    for (const role of Object.keys(ROLE_LABELS) as Array<keyof typeof ROLE_LABELS>) {
      expect(ROLE_START[role].sections.length).toBeGreaterThan(0)
      for (const id of ROLE_START[role].sections) expect(renderedIds.has(id), `${role} → ${id}`).toBe(true)
    }
  })

  it('links only to anchors that exist', () => {
    const hrefs = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]!)
    expect(hrefs.filter((id) => !renderedIds.has(id))).toEqual([])
  })
})
