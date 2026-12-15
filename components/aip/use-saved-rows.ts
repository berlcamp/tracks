'use client'

import { useCallback, useMemo, useState } from 'react'
import { useLoadingWhile } from '@/components/layout/loading-bar'
import { withSavedRows } from '@/lib/aip/saved-rows'
import type { PpaRowView, SavedPpa, Sector } from '@/types/tracks'

/**
 * The page's rows with any edit it has not caught up with yet, and the function that
 * records one. The bar at the top runs meanwhile, because the figures outside the grid
 * are still the page's.
 */
export function useSavedRows(
  pageRows: PpaRowView[], sectors: Sector[],
): [PpaRowView[], (saved: SavedPpa) => void] {
  const [saved, setSaved] = useState<ReadonlyMap<string, SavedPpa>>(() => new Map())
  const rows = useMemo(
    () => withSavedRows(pageRows, saved, sectors), [pageRows, saved, sectors])
  useLoadingWhile(rows !== pageRows)

  const showSaved = useCallback((row: SavedPpa) => {
    setSaved((current) => new Map(current).set(row.id, row))
  }, [])
  return [rows, showSaved]
}
