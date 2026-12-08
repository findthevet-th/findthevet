'use client'

import { FOCUS_OPTIONS, type FocusFilter } from '@/lib/focus'

export default function FocusChips({
  value, onChange, lang, counts,
}: {
  value: FocusFilter
  onChange: (f: FocusFilter) => void
  lang: string
  counts?: Partial<Record<FocusFilter, number>>
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {FOCUS_OPTIONS.map(o => {
        const active = o.key === value
        const n = counts?.[o.key]
        return (
          <button key={o.key} type="button" onClick={() => onChange(o.key)}
            className={`text-sm px-3 py-1.5 rounded-full border transition-colors ${
              active
                ? 'bg-primary-600 border-primary-600 text-white'
                : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-primary-400'
            }`}>
            {lang === 'en' ? o.en : o.th}
            {n !== undefined && <span className={active ? 'text-primary-100' : 'text-gray-400'}> {n}</span>}
          </button>
        )
      })}
    </div>
  )
}
