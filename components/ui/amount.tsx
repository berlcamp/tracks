import { money, moneyTotal } from '@/lib/format'

/**
 * A peso figure in a table, its centavos set back so the eye lands on the pesos.
 * The text is exactly moneyTotal()'s; `blankZero` prints a zero as the form does.
 */
export function Amount({ value, blankZero = false }: {
  value: number | string | null | undefined
  blankZero?: boolean
}) {
  const text = blankZero ? money(value) : moneyTotal(value)
  const point = text.lastIndexOf('.')
  if (point === -1) return <>{text}</>
  return (
    <>
      {text.slice(0, point)}
      <span data-centavos className="text-[0.88em] opacity-65">{text.slice(point)}</span>
    </>
  )
}
