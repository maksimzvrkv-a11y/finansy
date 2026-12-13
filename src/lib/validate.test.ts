import { describe, expect, it } from 'vitest'
import { readImportFile, validateImport } from './validate'

describe('валидация импорта', () => {
  it('принимает минимальный файл', () => {
    const result = validateImport({ version: 5, operations: [] })
    expect(result.ok).toBe(true)
  })

  it('объясняет неверный тип поля', () => {
    const result = validateImport({
      version: 5,
      accounts: [{ id: 'a', bank: 1, kind: 'вклад', name: 'Счёт' }]
    })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].path).toBe('счета → №1 → банк')
    expect(result.issues[0].message).toBe('ожидается строка')
  })

  it('проверяет тип счёта', () => {
    const result = validateImport({
      version: 5,
      accounts: [{ id: 'a', bank: 'Банк', kind: 'крипта', name: 'Счёт' }]
    })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].message).toContain('недопустимое значение')
    expect(result.issues[0].message).toContain('накопительный')
  })

  it('принимает розовый акцент', () => {
    const result = validateImport({
      version: 5,
      settings: { month: '2026-12', theme: 'dark', accent: 'pink' }
    })
    expect(result.ok).toBe(true)
  })

  it('отклоняет неизвестный акцент', () => {
    const result = validateImport({ version: 5, settings: { accent: 'red' } })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].path).toBe('настройки → акцент')
    expect(result.issues[0].message).toContain('pink')
  })

  it('отклоняет файл из будущей версии', () => {
    const result = validateImport({ version: 999, operations: [] })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].path).toBe('версия')
  })

  it('отклоняет пустой объект', () => {
    const result = validateImport({})
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].message).toContain('нет данных')
  })

  it('разбирает битый JSON с понятной ошибкой', () => {
    const result = readImportFile('{"version": 5, ')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].path).toBe('файл')
    expect(result.issues[0].message).toContain('некорректный JSON')
  })

  it('отклоняет повторяющиеся id', () => {
    const result = validateImport({
      version: 5,
      operations: [
        { id: 'o1', kind: 'income', date: '2026-12-01', month: '2026-12', amount: 1, title: 'x' },
        { id: 'o1', kind: 'income', date: '2026-12-02', month: '2026-12', amount: 1, title: 'y' }
      ]
    })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].path).toBe('операции → №2 → идентификатор')
    expect(result.issues[0].message).toContain('повторяется')
  })

  it('требует дату в формате ISO', () => {
    const result = validateImport({
      version: 5,
      operations: [
        { id: 'o1', kind: 'income', date: '01.12.2026', month: '2026-12', amount: 1, title: 'x' }
      ]
    })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].path).toBe('операции → №1 → дата')
    expect(result.issues[0].message).toBe('неверный формат')
  })

  it('отклоняет несуществующую дату', () => {
    const result = validateImport({
      version: 5,
      operations: [
        { id: 'o1', kind: 'income', date: '2026-02-31', month: '2026-02', amount: 1, title: 'x' }
      ]
    })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].path).toBe('операции → №1 → дата')
    expect(result.issues[0].message).toBe('несуществующая дата')
  })

  it('отклоняет отрицательную сумму операции', () => {
    const result = validateImport({
      version: 5,
      operations: [
        { id: 'o1', kind: 'income', date: '2026-12-01', month: '2026-12', amount: -100, title: 'x' }
      ]
    })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].path).toBe('операции → №1 → сумма')
    expect(result.issues[0].message).toBe('сумма не может быть отрицательной')
  })

  it('отклоняет месяц, не совпадающий с датой', () => {
    const result = validateImport({
      version: 5,
      operations: [
        {
          id: 'o1',
          kind: 'income',
          date: '2026-12-01',
          month: '2026-11',
          amount: 100,
          title: 'x'
        }
      ]
    })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].path).toBe('операции → №1 → месяц')
  })

  it('разрешает отрицательную корректировку', () => {
    const result = validateImport({
      version: 5,
      operations: [
        {
          id: 'o1',
          kind: 'correction',
          date: '2026-12-01',
          month: '2026-12',
          amount: -100,
          title: 'Корректировка'
        }
      ]
    })

    expect(result.ok).toBe(true)
  })

  it('отклоняет отрицательный взнос цели', () => {
    const result = validateImport({
      version: 5,
      accounts: [{ id: 'a', bank: 'Банк', kind: 'текущий', name: 'Счёт' }],
      goals: [
        {
          id: 'g1',
          name: 'Цель',
          target: 100000,
          accountId: 'a',
          priority: 0,
          rule: 'fixed',
          fixedAmount: -1000
        }
      ]
    })

    expect(result.ok).toBe(false)
  })

  it('отклоняет процент минимума больше 100', () => {
    const result = validateImport({
      version: 5,
      settings: { freeFloorPercent: 150 }
    })

    expect(result.ok).toBe(false)
  })

  it('проверяет ссылку цели на счёт без массива счетов', () => {
    const result = validateImport({
      version: 5,
      goals: [
        {
          id: 'g1',
          name: 'Цель',
          target: 100000,
          accountId: 'missing',
          priority: 0,
          rule: 'fixed'
        }
      ]
    })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].path).toBe('цели → №1 → счёт')
  })

  it('проверяет ссылку цели на счёт', () => {
    const result = validateImport({
      version: 5,
      accounts: [],
      goals: [
        {
          id: 'g1',
          name: 'Цель',
          target: 100000,
          accountId: 'missing',
          priority: 0,
          rule: 'fixed'
        }
      ]
    })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].path).toBe('цели → №1 → счёт')
    expect(result.issues[0].message).toContain('missing')
  })

  it('отклоняет день дохода больше 31', () => {
    const result = validateImport({
      version: 5,
      incomes: [{ id: 'i1', title: 'Зарплата', amount: 100000, day: 32, recurring: true }]
    })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].path).toBe('источники дохода → №1 → день')
    expect(result.issues[0].message).toContain('максимум 31')
  })

  it('отклоняет месяц разового дохода, не совпадающий с датой', () => {
    const result = validateImport({
      version: 5,
      incomes: [
        {
          id: 'i1',
          title: 'Аванс',
          amount: 5000,
          day: 1,
          date: '2026-12-01',
          recurring: false,
          month: '2026-11'
        }
      ]
    })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].path).toBe('источники дохода → №1 → месяц')
  })

  it('отклоняет операцию со ссылкой на отсутствующую цель', () => {
    const result = validateImport({
      version: 5,
      goals: [],
      operations: [
        {
          id: 'o1',
          kind: 'contribution',
          date: '2026-12-01',
          month: '2026-12',
          amount: 100,
          title: 'Взнос',
          goalId: 'missing'
        }
      ]
    })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].path).toBe('операции → №1 → цель')
    expect(result.issues[0].message).toContain('missing')
  })

  it('отклоняет операцию со ссылкой на отсутствующий источник', () => {
    const result = validateImport({
      version: 5,
      incomes: [],
      operations: [
        {
          id: 'o1',
          kind: 'income',
          date: '2026-12-01',
          month: '2026-12',
          amount: 100,
          title: 'Доход',
          sourceId: 'missing'
        }
      ]
    })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].path).toBe('операции → №1 → источник')
    expect(result.issues[0].message).toContain('missing')
  })

  it('отклоняет неудачную операцию', () => {
    const result = readImportFile(
      JSON.stringify({
        version: 5,
        operations: [{ id: 'o1', kind: 'unknown', date: '2026-12-01', month: '2026-12', amount: 1, title: 'x' }]
      })
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues[0].path).toBe('операции → №1 → тип')
  })
})
