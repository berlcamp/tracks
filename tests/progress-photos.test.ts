import { describe, expect, it } from 'vitest'
import { fitWithin, MAX_PHOTOS } from '@/lib/execution/photos'
import { progressSchema } from '@/lib/validations/execution'

const report = {
  ppaId: '95000000-0000-4000-8000-000000000001', asOfDate: '2027-03-31',
  percentComplete: '40', remarks: '',
}
const photo = { path: 'a/b.jpg', caption: ' Footing ' }

describe('photos on a progress report', () => {
  it('shrinks to the longest side and never enlarges', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 })
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 })
    expect(fitWithin(640, 480)).toEqual({ width: 640, height: 480 })
    expect(fitWithin(9000, 1)).toEqual({ width: 1600, height: 1 })
  })

  it('are optional, and so are their captions', () => {
    expect(progressSchema.parse(report).photos).toEqual([])
    expect(progressSchema.parse({ ...report, photos: [photo, { ...photo, caption: '' }] }).photos)
      .toEqual([{ path: 'a/b.jpg', caption: 'Footing' }, { path: 'a/b.jpg', caption: '' }])
  })

  it('refuses too many, and a percentage left blank', () => {
    expect(progressSchema.safeParse({ ...report, photos: Array(MAX_PHOTOS + 1).fill(photo) }).success).toBe(false)
    expect(progressSchema.safeParse({ ...report, percentComplete: ' ' }).success).toBe(false)
  })
})
