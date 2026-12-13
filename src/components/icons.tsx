import type { ReactNode } from 'react'

interface Props {
  size?: number
  className?: string
  strokeWidth?: number
}

function Svg({ size = 20, className, strokeWidth = 1.8, children }: Props & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

export function IconOverview(p: Props) {
  return (
    <Svg {...p}>
      <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
    </Svg>
  )
}

export function IconWallet(p: Props) {
  return (
    <Svg {...p}>
      <path d="M3.5 7.5a2.5 2.5 0 0 1 2.5-2.5h11.5a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H6a2.5 2.5 0 0 1-2.5-2.5z" />
      <path d="M3.5 8.5h16" />
      <circle cx="16.5" cy="13.5" r="1.1" fill="currentColor" stroke="none" />
    </Svg>
  )
}

export function IconTarget(p: Props) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.8" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </Svg>
  )
}

export function IconChart(p: Props) {
  return (
    <Svg {...p}>
      <path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12z" />
      <path d="M14.5 3.9A8.5 8.5 0 0 1 20.1 9.5H14.5z" />
    </Svg>
  )
}

export function IconSettings(p: Props) {
  return (
    <Svg {...p}>
      <path d="M4 7h9" />
      <path d="M17 7h3" />
      <circle cx="15" cy="7" r="2" />
      <path d="M4 17h3" />
      <path d="M11 17h9" />
      <circle cx="9" cy="17" r="2" />
      <path d="M4 12h7" />
      <path d="M15 12h5" />
      <circle cx="13" cy="12" r="2" />
    </Svg>
  )
}

export function IconCopy(p: Props) {
  return (
    <Svg {...p}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M15 5.5A1.5 1.5 0 0 0 13.5 4H5.5A1.5 1.5 0 0 0 4 5.5v8A1.5 1.5 0 0 0 5.5 15" />
    </Svg>
  )
}

export function IconPlus(p: Props) {
  return (
    <Svg {...p}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </Svg>
  )
}

export function IconChevronLeft(p: Props) {
  return (
    <Svg {...p}>
      <path d="M14.5 5.5 8 12l6.5 6.5" />
    </Svg>
  )
}

export function IconChevronRight(p: Props) {
  return (
    <Svg {...p}>
      <path d="M9.5 5.5 16 12l-6.5 6.5" />
    </Svg>
  )
}

export function IconCheck(p: Props) {
  return (
    <Svg {...p}>
      <path d="M5 12.5 9.5 17 19 7" />
    </Svg>
  )
}

export function IconAlert(p: Props) {
  return (
    <Svg {...p}>
      <path d="M12 4.5 21 19.5H3z" />
      <path d="M12 9.5v4.5" />
      <circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none" />
    </Svg>
  )
}

export function IconClose(p: Props) {
  return (
    <Svg {...p}>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </Svg>
  )
}

export function IconTrash(p: Props) {
  return (
    <Svg {...p}>
      <path d="M4.5 7h15" />
      <path d="M9.5 7V5h5v2" />
      <path d="M6.5 7l1 12.5h9l1-12.5" />
      <path d="M10.5 11v5" />
      <path d="M13.5 11v5" />
    </Svg>
  )
}

export function IconPencil(p: Props) {
  return (
    <Svg {...p}>
      <path d="M4 20l.8-4.2L15.6 5a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.2 19.2z" />
      <path d="M14.5 6.5 17.5 9.5" />
    </Svg>
  )
}

export function IconArrowUp(p: Props) {
  return (
    <Svg {...p}>
      <path d="M12 19V5" />
      <path d="M6 11l6-6 6 6" />
    </Svg>
  )
}

export function IconArrowDown(p: Props) {
  return (
    <Svg {...p}>
      <path d="M12 5v14" />
      <path d="M6 13l6 6 6-6" />
    </Svg>
  )
}

export function IconDownload(p: Props) {
  return (
    <Svg {...p}>
      <path d="M12 4v10" />
      <path d="M8 10.5l4 4 4-4" />
      <path d="M5 19h14" />
    </Svg>
  )
}

export function IconUpload(p: Props) {
  return (
    <Svg {...p}>
      <path d="M12 20V10" />
      <path d="M8 13.5l4-4 4 4" />
      <path d="M5 5h14" />
    </Svg>
  )
}

export function IconCalendar(p: Props) {
  return (
    <Svg {...p}>
      <rect x="4" y="5.5" width="16" height="15" rx="2" />
      <path d="M4 10h16" />
      <path d="M8 3.5v4" />
      <path d="M16 3.5v4" />
    </Svg>
  )
}

export function IconSun(p: Props) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
    </Svg>
  )
}

export function IconMoon(p: Props) {
  return (
    <Svg {...p}>
      <path d="M20 14.5A8 8 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z" />
    </Svg>
  )
}
