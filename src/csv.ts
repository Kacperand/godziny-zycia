// Czytanie wyciągu z banku. Wszystko dzieje się w przeglądarce.

export type Mapping = { date: number; description: number; amount: number }
export type Table = { headers: string[]; rows: string[][] }
export type Payment = { date: Date; merchant: string; description: string; grosze: number }
export type Subscription = { merchant: string; monthly: number; previous: number | null }

export const CATEGORIES = ['Jedzenie', 'Na mieście', 'Transport', 'Rozrywka', 'Rachunki', 'Zakupy', 'Zdrowie i sport', 'Inne', 'Pomiń']

/** Banki zapisują polskie znaki w UTF-8 albo w starszym Windows-1250. */
export function decode(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    return new TextDecoder('windows-1250').decode(buffer)
  }
}

function split(text: string, separator: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell.trim() === '') { quoted = true; cell = '' }
    else if (c === separator) { row.push(cell.trim()); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell.trim()); rows.push(row); row = []; cell = ''
    } else cell += c
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row) }
  return rows.filter((r) => r.some((v) => v !== ''))
}

const plain = (s: string) => s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Znajduje separator i wiersz z nazwami kolumn (nad nim banki dopisują swoje informacje). */
export function readTable(text: string): Table | null {
  let best: { table: Table; score: number } | null = null
  for (const separator of [';', ',', '\t']) {
    const rows = split(text, separator)
    let header = rows.findIndex((r) => r.length > 2 && r.some((v) => /data|date/.test(plain(v))) && r.some((v) => /kwota|amount|obciazen/.test(plain(v))))
    if (header < 0) {
      const widest = rows.reduce((max, r) => Math.max(max, r.length), 0)
      header = rows.findIndex((r) => r.length === widest)
    }
    if (header < 0 || rows[header].length < 3) continue
    const body = rows.slice(header + 1).filter((r) => r.length >= 3)
    const width = body.reduce((max, r) => Math.max(max, r.length), rows[header].length)
    const headers = Array.from({ length: width }, (_, i) => (rows[header][i] ?? '').replace(/^#/, ''))
    const score = body.filter((r) => r.some((v) => parseDate(v)) && r.some((v) => parseAmount(v) !== null)).length
    if (!best || score > best.score) best = { table: { headers, rows: body }, score }
  }
  return best && best.table.rows.length ? best.table : null
}

export type Options = Record<keyof Mapping, number[]>

/** Dla każdego pola zostawia tylko kolumny, których zawartość do niego pasuje. */
export function columnOptions({ headers, rows }: Table): Options {
  const options: Options = { date: [], description: [], amount: [] }
  // Oceniamy tylko wiersze z datą, żeby stopka banku (np. saldo) nie myliła.
  const dated = rows.filter((r) => r.some((v) => parseDate(v) !== null)).slice(0, 50)
  headers.forEach((header, i) => {
    const values = dated.map((r) => r[i] ?? '').filter((v) => v !== '')
    if (!values.length) return
    const share = (test: (v: string) => boolean) => values.filter(test).length / values.length
    const length = values.reduce((sum, v) => sum + v.length, 0) / values.length
    if (share((v) => parseDate(v) !== null) >= 0.6) options.date.push(i)
    // Numery kont i saldo też są liczbami, ale nie są kwotami wydatków.
    else if (share((v) => Math.abs(parseAmount(v) ?? Infinity) < 1e11) >= 0.6) {
      if (!/saldo|rachun|konto|numer|\bnr\b/.test(plain(header))) options.amount.push(i)
    } else if (share((v) => /\p{L}/u.test(v)) >= 0.5 && length > 3 && header !== '') options.description.push(i)
  })
  return options
}

/** Zwraca -1, gdy nie da się pewnie wskazać kolumny. */
export function guessMapping(table: Table): Mapping {
  const options = columnOptions(table)
  const find = (allowed: number[], ...patterns: RegExp[]) => {
    for (const p of patterns) {
      const i = allowed.find((index) => p.test(plain(table.headers[index])))
      if (i !== undefined) return i
    }
    return -1
  }
  const only = (allowed: number[]) => (allowed.length === 1 ? allowed[0] : -1)
  const date = find(options.date, /data (operacji|transakcji)/, /data|date/)
  const description = find(options.description, /opis/, /tytul/, /kontrahent|odbiorca|description/)
  const amount = find(options.amount, /kwota (transakcji|operacji)/, /^kwota/, /kwota|amount|obciazen/)
  return {
    date: date >= 0 ? date : only(options.date),
    description: description >= 0 ? description : only(options.description),
    amount: amount >= 0 ? amount : only(options.amount),
  }
}

export function parseDate(text: string): Date | null {
  const iso = text.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/)
  const pl = text.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})/)
  if (!iso && !pl) return null
  const [y, m, d] = iso ? [+iso[1], +iso[2], +iso[3]] : [+pl![3], +pl![2], +pl![1]]
  const date = new Date(y, m - 1, d)
  return date.getMonth() === m - 1 && date.getDate() === d ? date : null
}

/** "-1 234,56 PLN" -> -123456 groszy */
export function parseAmount(text: string): number | null {
  let s = text.replace(/\u2212/g, '-').replace(/\s|PLN|zł/gi, '')
  if (!/^[+-]?\d[\d.,]*$/.test(s)) return null
  const decimal = s.match(/[.,](\d{1,2})$/)
  const whole = (decimal ? s.slice(0, decimal.index) : s).replace(/[.,]/g, '')
  s = whole + (decimal ? '.' + decimal[1] : '')
  const value = Math.round(Number(s) * 100)
  return Number.isFinite(value) ? value : null
}

/** Z "ZAKUP PRZY UŻYCIU KARTY BIEDRONKA 1234 WARSZAWA" robi "Biedronka Warszawa". */
export function cleanMerchant(description: string): string {
  const words = description
    .replace(/(zakup przy użyciu karty|płatność kartą|transakcja kartą|zakup kartą|zakup blik|płatność blik|płatność web[^:]*|tytuł:|lokalizacja:|adres:|miasto:.*$|kraj:.*$)/gi, ' ')
    .split(/\s+/)
    .filter((w) => w && !/\d{3,}|^\d+$|^(pl|pol|pln|blik|karta|zakup|data|transakcji|operacji|miasto|kraj)$/i.test(w))
  const name = words.slice(0, 2).join(' ').replace(/[*:;,\s]+$/g, '')
  if (!name) return 'Nieznany'
  return name.toLowerCase().replace(/(^|\s)(\S)/g, (_, space, letter) => space + letter.toUpperCase())
}

const OWN_TRANSFER = /przelew wlasny|przelew wewnetrzny|na konto oszczednosciowe|splata karty/

export function toPayments(table: Table, map: Mapping): { payments: Payment[]; skipped: number; noMinus: boolean } {
  const parsed = table.rows.map((row) => {
    let description = row[map.description] ?? ''
    // Niektóre banki rozbijają opis na kolejne kolumny bez nazwy.
    for (let i = map.description + 1; i < table.headers.length && table.headers[i] === ''; i++) description += ' ' + (row[i] ?? '')
    return { date: parseDate(row[map.date] ?? ''), grosze: parseAmount(row[map.amount] ?? ''), description: description.trim() }
  })
  const valid = parsed.filter((p): p is { date: Date; grosze: number; description: string } => p.date !== null && p.grosze !== null && p.grosze !== 0)
  const noMinus = !valid.some((p) => p.grosze < 0)
  const payments = valid
    .filter((p) => (noMinus || p.grosze < 0) && !OWN_TRANSFER.test(plain(p.description)))
    .map((p) => ({ date: p.date, description: p.description, merchant: cleanMerchant(p.description), grosze: Math.abs(p.grosze) }))
    .sort((a, b) => b.date.getTime() - a.date.getTime())
  return { payments, skipped: table.rows.length - payments.length, noMinus }
}

const RULES: [string, RegExp][] = [
  ['Na mieście', /restaur|pizz|mcdonald|\bkfc\b|kawiar|cafe|starbucks|costa|glovo|pyszne|uber ?eats|wolt|kebab|sushi|bistro|\bbar\b/],
  ['Jedzenie', /biedronka|lidl|zabka|auchan|carrefour|kaufland|\bdino\b|netto|stokrotka|piekarnia|delikatesy|spozyw/],
  ['Transport', /orlen|\bbp\b|shell|circle k|\buber\b|\bbolt\b|\bpkp\b|\bmpk\b|\bztm\b|jakdojade|intercity|parking|paliw/],
  ['Rozrywka', /netflix|spotify|\bhbo\b|disney|youtube|cinema|multikino|\bkino\b|steam|playstation|filmoteka|tidal|empik go/],
  ['Rachunki', /czynsz|\bprad\b|tauron|\bpge\b|enea|\borange\b|\bplay\b|t-mobile|polkomtel|\bupc\b|vectra|internet|\bgaz\b|ubezpiecz/],
  ['Zdrowie i sport', /aptek|silownia|fitness|\bgym\b|medicover|luxmed|multisport|zdrofit/],
  ['Zakupy', /allegro|zalando|amazon|rossmann|\bh&m\b|reserved|media ?expert|ikea|empik|pepco|hebe/],
]

export function categorize(description: string): string {
  const text = plain(description)
  return RULES.find(([, rule]) => rule.test(text))?.[0] ?? 'Inne'
}

/** Subskrypcja: ta sama firma, raz w miesiącu, w podobnych odstępach i kwotach. */
export function findSubscriptions(payments: Payment[]): Subscription[] {
  const groups = new Map<string, Payment[]>()
  for (const p of payments) groups.set(p.merchant, [...(groups.get(p.merchant) ?? []), p])
  const result: Subscription[] = []
  for (const [merchant, list] of groups) {
    if (list.length < 2) continue
    const sorted = [...list].sort((a, b) => a.date.getTime() - b.date.getTime())
    const regular = sorted.every((p, i) => {
      if (i === 0) return true
      const days = (p.date.getTime() - sorted[i - 1].date.getTime()) / 86_400_000
      const change = p.grosze / sorted[i - 1].grosze
      return days >= 25 && days <= 36 && change > 0.7 && change < 1.5
    })
    const sameAmount = sorted[0].grosze === sorted[sorted.length - 1].grosze
    if (!regular || (sorted.length === 2 && !sameAmount)) continue
    const monthly = sorted[sorted.length - 1].grosze
    const older = [...sorted].reverse().find((p) => p.grosze !== monthly)
    result.push({ merchant, monthly, previous: older && older.grosze < monthly ? older.grosze : null })
  }
  return result.sort((a, b) => b.monthly - a.monthly)
}

/** Zmyślony wyciąg z trzech miesięcy. */
export function sampleCsv(): string {
  const lines = ['Przykładowy wyciąg (dane zmyślone)', '', 'Data operacji;Opis operacji;Kwota']
  for (const [month, netflix] of [['09', '49,00'], ['10', '49,00'], ['11', '60,00']]) {
    const add = (day: string, text: string, amount: string) => lines.push(`${day}.${month}.2026;${text};${amount}`)
    add('01', 'Przelew przychodzący WYPŁATA', '5 040,00 PLN')
    add('02', 'Przelew własny na konto oszczędnościowe', '-500,00')
    add('03', 'ZAKUP KARTĄ NETFLIX.COM', `-${netflix}`)
    add('05', 'ZAKUP KARTĄ SPOTIFY', '-23,99')
    add('06', 'ZAKUP KARTĄ SIŁOWNIA FORMA WARSZAWA', '-120,00')
    add('07', 'ZAKUP KARTĄ BIEDRONKA 1234 WARSZAWA', '-187,45')
    add('09', 'ZAKUP BLIK PYSZNE.PL', '-58,90')
    add('12', 'ZAKUP KARTĄ ORLEN STACJA 55', '-210,30')
    add('14', 'ZAKUP KARTĄ KAWIARNIA ZIARNO', '-19,00')
    add('18', 'ZAKUP KARTĄ LIDL WARSZAWA', '-143,20')
    add('21', 'ZAKUP KARTĄ KAWIARNIA ZIARNO', '-22,00')
    add('24', 'PŁATNOŚĆ BLIK ALLEGRO', month === '10' ? '-249,00' : '-89,99')
  }
  return lines.join('\n')
}
