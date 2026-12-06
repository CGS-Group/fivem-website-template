import type { ReactNode } from 'react'

export function EmptyState({ icone, titre, description, action }: { icone?: ReactNode; titre: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      {icone ? <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.05] text-white/40">{icone}</div> : null}
      <div>
        <p className="text-sm font-semibold text-white/85">{titre}</p>
        {description ? <p className="mt-1 max-w-sm text-[13px] text-white/45">{description}</p> : null}
      </div>
      {action}
    </div>
  )
}
