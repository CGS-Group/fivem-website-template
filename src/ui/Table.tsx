import type { ReactNode, TdHTMLAttributes } from 'react'
import { cx } from './cx'

/** Tableau de données : défilement horizontal sur petit écran. */
export function Table({ entetes, children, label }: { entetes: ReactNode[]; children: ReactNode; label: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-left text-sm" aria-label={label}>
        <thead>
          <tr className="border-b border-white/[0.06] text-xs tracking-wide text-white/40 uppercase">
            {entetes.map((e, i) => (
              <th key={i} scope="col" className="px-5 py-3 font-medium">
                {e}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.05]">{children}</tbody>
      </table>
    </div>
  )
}

export function Cell({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cx('px-5 py-3 align-middle text-white/75', className)} {...props} />
}
