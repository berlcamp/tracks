/** Photographs on a progress report: the bucket they live in, and what is sent to it. */

export const PROGRESS_BUCKET = 'tracks-progress'
export const MAX_PHOTOS = 10
export const MAX_CAPTION = 300

/** Enough for a full-screen look, and about a tenth of what a phone camera writes. */
const LONGEST_SIDE = 1600

/** The size a photo is sent at: never enlarged, the longest side capped. */
export function fitWithin(width: number, height: number, longest = LONGEST_SIDE) {
  const scale = Math.min(1, longest / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

/**
 * Redraws a photo as a smaller JPEG, in the browser. An office uploads these over a
 * site's mobile signal, and a redrawn photo carries none of the original's metadata,
 * the camera's GPS position included.
 */
export async function shrinkPhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('This browser cannot prepare photos.')
    // A transparent PNG would otherwise come out black.
    context.fillStyle = '#fff'
    context.fillRect(0, 0, width, height)
    context.drawImage(bitmap, 0, 0, width, height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('The photo could not be prepared.'))),
        'image/jpeg', 0.82,
      )
    })
  } finally {
    bitmap.close()
  }
}
