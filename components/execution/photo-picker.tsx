'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MAX_CAPTION, MAX_PHOTOS, shrinkPhoto } from '@/lib/execution/photos'

export interface PickedPhoto {
  key: string
  name: string
  blob: Blob
  preview: string
  caption: string
  /** Set once it is in storage, so saving again after a failure does not resend it. */
  path?: string
}

/**
 * Photos chosen for a report, each with an optional caption. They are prepared as they
 * are picked, so a file that cannot be read says so here rather than at saving.
 */
export function PhotoPicker({ photos, onChange, onPreparing, disabled }: {
  photos: PickedPhoto[]
  onChange: (update: (photos: PickedPhoto[]) => PickedPhoto[]) => void
  onPreparing: (preparing: boolean) => void
  disabled: boolean
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [preparing, setPreparing] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  // Previews are held in memory by the browser until they are let go.
  const held = useRef<string[]>([])
  useEffect(() => () => { held.current.forEach((url) => URL.revokeObjectURL(url)) }, [])

  async function add(files: File[]) {
    const room = MAX_PHOTOS - photos.length
    const unread: string[] = []
    setProblem(null)
    setPreparing(true)
    onPreparing(true)
    for (const file of files.slice(0, room)) {
      try {
        const blob = await shrinkPhoto(file)
        const preview = URL.createObjectURL(blob)
        held.current.push(preview)
        onChange((current) => [...current, {
          key: crypto.randomUUID(), name: file.name, blob, preview, caption: '',
        }])
      } catch {
        unread.push(file.name)
      }
    }
    setPreparing(false)
    onPreparing(false)
    setProblem([
      unread.length > 0
        ? `Could not read ${unread.join(', ')}. Save it as a JPG or PNG and add it again.` : '',
      files.length > room
        ? `Only ${MAX_PHOTOS} photos fit in one report, so ${files.length - room} ${files.length - room === 1 ? 'was' : 'were'} left out.` : '',
    ].filter(Boolean).join(' ') || null)
  }

  const full = photos.length >= MAX_PHOTOS

  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={id}>Photos (optional)</Label>
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {preparing ? 'Preparing photos…'
            : photos.length > 0 ? `${photos.length} of ${MAX_PHOTOS}` : `Up to ${MAX_PHOTOS}`}
        </span>
      </div>

      {photos.length > 0 ? (
        <ul className="grid gap-2">
          {photos.map((photo, index) => (
            <li key={photo.key}
                className="flex min-w-0 items-center gap-3 rounded-md border border-border p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- a local preview */}
              <img src={photo.preview} alt={photo.name}
                   className="size-14 shrink-0 rounded bg-muted object-cover" />
              <Input
                aria-label={`Caption for photo ${index + 1}`}
                placeholder="Caption (optional)"
                maxLength={MAX_CAPTION}
                value={photo.caption}
                disabled={disabled}
                onChange={(event) => {
                  const caption = event.target.value
                  onChange((current) =>
                    current.map((p) => (p.key === photo.key ? { ...p, caption } : p)))
                }}
              />
              <Button type="button" variant="ghost" size="icon" disabled={disabled}
                      aria-label={`Leave out photo ${index + 1}`}
                      onClick={() => {
                        onChange((current) => current.filter((p) => p.key !== photo.key))
                        setProblem(null)
                      }}>
                <X className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      <input
        ref={input} id={id} type="file" accept="image/*" multiple className="sr-only"
        tabIndex={-1} disabled={disabled || preparing || full}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          // Cleared so that the same file can be picked again after being left out.
          event.target.value = ''
          if (files.length > 0) void add(files)
        }}
      />
      <Button type="button" variant="outline" className="h-11 border-dashed"
              disabled={disabled || preparing || full}
              onClick={() => input.current?.click()}>
        <ImagePlus className="size-4" /> {photos.length > 0 ? 'Add more photos' : 'Add photos'}
      </Button>

      {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
    </div>
  )
}
