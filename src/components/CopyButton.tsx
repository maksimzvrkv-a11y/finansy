import { useState } from 'react'
import { IconCheck, IconCopy } from './icons'
import { cx, useToast } from './ui'

async function writeClipboard(text: string): Promise<void> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return
    }
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
  }
}

export function CopyButton({
  text,
  mode = 'icon',
  label = 'Скопировать',
  className
}: {
  text: string
  mode?: 'icon' | 'button'
  label?: string
  className?: string
}) {
  const toast = useToast()
  const [done, setDone] = useState(false)

  const copy = async () => {
    await writeClipboard(text)
    setDone(true)
    toast('Скопировано')
    window.setTimeout(() => setDone(false), 1400)
  }

  if (mode === 'button') {
    return (
      <button
        type="button"
        onClick={copy}
        className={cx(
          'inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface2',
          className
        )}
        aria-label={label}
      >
        {done ? <IconCheck size={16} /> : <IconCopy size={16} />}
        {done ? 'Скопировано' : label}
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label}
      title={label}
      className={cx(
        'grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-line bg-surface text-ink-faint transition-colors hover:bg-surface2 hover:text-ink',
        className
      )}
    >
      {done ? <IconCheck size={15} /> : <IconCopy size={15} />}
    </button>
  )
}
