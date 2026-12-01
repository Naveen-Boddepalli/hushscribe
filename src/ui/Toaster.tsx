import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { dismissToast, subscribeToasts, type ToastItem } from './toast'

const ICONS = { ok: CircleCheck, error: CircleAlert, info: Info }

export function Toaster() {
  const [list, setList] = useState<ToastItem[]>([])
  useEffect(() => subscribeToasts(setList), [])
  return (
    <div className="toaster" role="status" aria-live="polite">
      {list.map((t) => {
        const Icon = ICONS[t.kind ?? 'info']
        return (
          <div key={t.id} className={`toast ${t.kind ?? 'info'}${t.leaving ? ' leaving' : ''}`}>
            <span className="toast-icon">
              <Icon />
            </span>
            <div className="toast-body">
              <div className="toast-title">{t.title}</div>
              {t.sub && <div className="toast-sub">{t.sub}</div>}
            </div>
            {t.action && (
              <button
                className="sm"
                onClick={() => {
                  t.action!.run()
                  dismissToast(t.id)
                }}
              >
                {t.action.label}
              </button>
            )}
            <button className="ghost icon sm" onClick={() => dismissToast(t.id)} aria-label="Dismiss">
              <X />
            </button>
          </div>
        )
      })}
    </div>
  )
}
