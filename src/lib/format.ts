const rubFmt = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 0,
  minimumFractionDigits: 0
})

export function rub(n: number): string {
  const v = Math.round(Number.isFinite(n) ? n : 0)
  const sign = v < 0 ? '−' : ''
  return `${sign}${rubFmt.format(Math.abs(v))} ₽`
}

export function num(n: number): string {
  return rubFmt.format(Math.round(Number.isFinite(n) ? n : 0))
}

export function pct(n: number, digits = 0): string {
  return `${n.toFixed(digits).replace('.', ',')}%`
}

function normalizeSeparators(text: string): string {
  const lastComma = text.lastIndexOf(',')
  const lastDot = text.lastIndexOf('.')

  if (lastComma >= 0 && lastDot >= 0) {
    const decimal = lastComma > lastDot ? ',' : '.'
    const thousands = decimal === ',' ? '.' : ','
    return text.split(thousands).join('').replace(decimal, '.')
  }

  if (lastComma >= 0) {
    const parts = text.split(',')
    if (parts.length > 2) {
      const last = parts.pop()!
      const head = parts.join('')
      return last.length === 3 ? `${head}${last}` : `${head}.${last}`
    }
    return text.replace(',', '.')
  }

  if (lastDot >= 0) {
    const parts = text.split('.')
    if (parts.length > 2) {
      const last = parts.pop()!
      const head = parts.join('')
      return last.length === 3 ? `${head}${last}` : `${head}.${last}`
    }
    if (/^\d{1,3}\.\d{3}$/.test(text)) return text.replace('.', '')
    return text
  }

  return text
}

export function parseMoney(input: string): number {
  if (!input) return 0
  const negative = input.trim().startsWith('-')
  const text = input.replace(/[^\d.,]/g, '')
  if (!text) return 0

  const parsed = Number.parseFloat(normalizeSeparators(text))
  if (!Number.isFinite(parsed)) return 0
  const rounded = Math.round(Math.abs(parsed))
  return negative ? -rounded : rounded
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(Math.max(n, min), max)
}

export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n) % 100
  const last = abs % 10
  if (abs > 10 && abs < 20) return many
  if (last > 1 && last < 5) return few
  if (last === 1) return one
  return many
}

export function daysWord(n: number): string {
  return plural(n, 'день', 'дня', 'дней')
}

export function monthsWord(n: number): string {
  return plural(n, 'месяц', 'месяца', 'месяцев')
}

export function monthsPhrase(n: number): string {
  return `${n} ${monthsWord(n)}`
}
