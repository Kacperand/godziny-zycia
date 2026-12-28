// Obliczenia. Kwoty trzymamy w groszach (liczby całkowite).

export type Period = 'tydzien' | 'miesiac'

export type Expense = {
  id: string
  emoji: string
  name: string
  price: string // to, co wpisał użytkownik, np. "49,99"
  times: string // ile razy w okresie
  period: Period
  selected: boolean
}

export const START_EXPENSES: Expense[] = [
  { id: 'kawa', emoji: '☕', name: 'Kawa na mieście', price: '15', times: '3', period: 'tydzien', selected: true },
  { id: 'netflix', emoji: '🎬', name: 'Netflix', price: '49', times: '1', period: 'miesiac', selected: true },
  { id: 'dowoz', emoji: '🍔', name: 'Jedzenie z dowozem', price: '50', times: '1', period: 'tydzien', selected: false },
  { id: 'silownia', emoji: '🏋️', name: 'Siłownia', price: '120', times: '1', period: 'miesiac', selected: true },
  { id: 'spotify', emoji: '🎧', name: 'Spotify', price: '24', times: '1', period: 'miesiac', selected: false },
  { id: 'taxi', emoji: '🚕', name: 'Taksówki', price: '30', times: '1', period: 'tydzien', selected: false },
]

/** Zamienia tekst "1 234,50" na liczbę. Błędny lub ujemny tekst daje 0. */
export function parseNumber(text: string): number {
  const value = Number(text.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(value) && value > 0 ? value : 0
}

export function yearlyGrosze(e: Expense): number {
  const perYear = e.period === 'tydzien' ? 52 : 12
  return Math.round(parseNumber(e.price) * 100) * parseNumber(e.times) * perYear
}

export function sumGrosze(list: Expense[]): number {
  return Math.round(list.reduce((sum, e) => sum + yearlyGrosze(e), 0))
}

export function hours(grosze: number, rateGrosze: number): number {
  return rateGrosze > 0 ? grosze / rateGrosze : 0
}

export function formatHours(h: number): string {
  if (h > 0 && h < 1) return '<1'
  return Math.round(h).toLocaleString('pl-PL')
}

export function formatZl(grosze: number): string {
  return Math.round(grosze / 100).toLocaleString('pl-PL') + ' zł'
}

/** 1 godzina, 2 godziny, 5 godzin */
export function hoursWord(h: number): string {
  const n = Math.round(h)
  if (h > 0 && h < 1) return 'godziny'
  if (n === 1) return 'godzina'
  const last = n % 10
  const lastTwo = n % 100
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? 'godziny' : 'godzin'
}
