import { describe, expect, it } from 'vitest'
import { parseMoney } from './format'

describe('parseMoney', () => {
  it('понимает пробелы как разделители тысяч', () => {
    expect(parseMoney('150 000')).toBe(150000)
    expect(parseMoney('1 234 567')).toBe(1234567)
  })

  it('понимает запятую как десятичный разделитель', () => {
    expect(parseMoney('12,5')).toBe(13)
    expect(parseMoney('1 500,50')).toBe(1501)
  })

  it('понимает точку как десятичный разделитель', () => {
    expect(parseMoney('1500.50')).toBe(1501)
  })

  it('различает тысячи и копейки при обоих разделителях', () => {
    expect(parseMoney('1.500,50')).toBe(1501)
    expect(parseMoney('1,500.50')).toBe(1501)
  })

  it('трактует точку с тремя знаками как тысячи', () => {
    expect(parseMoney('1.500')).toBe(1500)
    expect(parseMoney('1.500.000')).toBe(1500000)
  })

  it('возвращает ноль для пустого и мусорного ввода', () => {
    expect(parseMoney('')).toBe(0)
    expect(parseMoney('abc')).toBe(0)
  })

  it('сохраняет минус', () => {
    expect(parseMoney('-1 500,50')).toBe(-1501)
  })
})
