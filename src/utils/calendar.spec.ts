import { describe, expect, it } from 'vitest'
import type { CompanyCalendar } from '../types'
import { calculateEndDate, getChargedDaysBetween, getWorkingDaysBetween, isWeeklyWorkDay } from './calendar'

// Apercu a l'ecran : memes cas que le serveur (leave-request-holiday-friday.spec.ts).
const day = (enabled: boolean) => ({ enabled })
function calendar(holidays: string[]) {
  return {
    workingDays: {
      sunday: day(false), monday: day(true), tuesday: day(true), wednesday: day(true),
      thursday: day(true), friday: day(true), saturday: day(false),
    },
    holidays: holidays.map((date) => ({ date, isRecurring: false, name: 'Ferie' })),
  } as unknown as CompanyCalendar
}
const noel = calendar(['2026-12-25'])

describe('vendredi ferie et week-end', () => {
  it('compte le week-end quand le conge se poursuit apres le vendredi ferie', () => {
    expect(getChargedDaysBetween('2026-12-21', '2026-12-31', noel)).toBe(10)
    expect(getChargedDaysBetween('2026-12-28', '2027-01-08', calendar(['2027-01-01']))).toBe(13)
  })

  it('ne le compte pas quand le conge s\'arrete avant la reprise', () => {
    expect(getChargedDaysBetween('2026-12-21', '2026-12-24', noel)).toBe(4)
    expect(getChargedDaysBetween('2026-12-21', '2026-12-27', noel)).toBe(4)
  })

  it('ne change rien pour un expatrie ni pour un vendredi travaille', () => {
    expect(getChargedDaysBetween('2026-12-21', '2026-12-31', noel, 'full', 'full', true)).toBe(8)
    expect(getChargedDaysBetween('2026-12-14', '2026-12-22', noel)).toBe(9)
  })

  it('saisie par nombre de jours : meme total', () => {
    const result = calculateEndDate('2026-12-21', 9, noel)
    expect(result.endDate).toBe('2026-12-31')
    expect(result.chargedDays).toBe(10)
  })

  it('saisie par date de fin : la date choisie est gardee', () => {
    const days = getWorkingDaysBetween('2026-12-21', '2026-12-31', noel)
    expect(days).toBe(9)
    expect(calculateEndDate('2026-12-21', days, noel).endDate).toBe('2026-12-31')
  })

  it('toute date de fin travaillee dans la semaine est gardee, feries compris', () => {
    const holidays = calendar(['2026-12-24', '2026-12-25', '2027-01-01'])
    const iso = (offset: number) => {
      const d = new Date(Date.UTC(2026, 11, 14 + offset))
      return d.toISOString().slice(0, 10)
    }
    let checked = 0
    for (let from = 0; from < 21; from++) {
      for (let to = from; to < from + 21; to++) {
        const [start, end] = [iso(from), iso(to)]
        const worked = (s: string) => isWeeklyWorkDay(new Date(`${s}T00:00:00`), holidays)
        if (!worked(start) || !worked(end)) continue
        for (const period of ['full', 'pm'] as const) {
          const days = getWorkingDaysBetween(start, end, holidays, period)
          const result = calculateEndDate(start, days, holidays, period)
          expect([start, period, result.endDate, result.endPeriod]).toEqual([start, period, end, 'full'])
          checked++
        }
      }
    }
    expect(checked).toBeGreaterThan(200)
  })
})
