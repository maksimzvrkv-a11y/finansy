import { NavLink } from 'react-router-dom'
import { IconChart, IconOverview, IconSettings, IconTarget, IconWallet } from './icons'
import { cx } from './ui'

const items = [
  { to: '/', label: 'Обзор', Icon: IconOverview, end: true },
  { to: '/finances', label: 'Финансы', Icon: IconWallet, end: false },
  { to: '/goals', label: 'Цели', Icon: IconTarget, end: false },
  { to: '/analytics', label: 'Аналитика', Icon: IconChart, end: false },
  { to: '/settings', label: 'Настройки', Icon: IconSettings, end: false }
]

export function TabBar() {
  return (
    <nav
      aria-label="Основная навигация"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="mx-auto grid max-w-[480px] grid-cols-5">
        {items.map(({ to, label, Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cx(
                'flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors',
                isActive ? 'text-accent' : 'text-ink-faint hover:text-ink-soft'
              )
            }
          >
            {({ isActive }) => (
              <>
                <span className="relative">
                  <Icon size={21} strokeWidth={isActive ? 2.1 : 1.8} />
                  {isActive && (
                    <span className="absolute -right-2 -top-1 h-1.5 w-1.5 rounded-full bg-accent" />
                  )}
                </span>
                <span>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
