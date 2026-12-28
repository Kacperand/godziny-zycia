import { useEffect, useRef, useState } from 'react'
import { CATEGORIES, categorize, columnOptions, decode, findSubscriptions, guessMapping, readTable, sampleCsv, toPayments } from './csv'
import type { Mapping, Table } from './csv'
import { formatHours, formatZl, hours, hoursWord } from './logic'

const BANKS = [
  ['mBank', 'https://www.mbank.pl/indywidualny/aplikacja-i-serwis/pytania-i-odpowiedzi-serwis/historia-w-serwisie-transakcyjnym/'],
  ['PKO BP', 'https://www.pkobp.pl/aktualnosci/bankowosc-elektroniczna/zmiany-w-historii-konta-aplikacja-serwis'],
  ['ING', 'https://www.ing.pl'],
]
const FIELDS: [keyof Mapping, string][] = [['date', 'Data'], ['description', 'Opis'], ['amount', 'Kwota']]
const exactZl = (grosze: number) => (grosze / 100).toLocaleString('pl-PL', { minimumFractionDigits: 2 }) + ' zł'

export default function Deep({ rateGrosze }: { rateGrosze: number }) {
  const [table, setTable] = useState<Table | null>(null)
  const [mapping, setMapping] = useState<Mapping>({ date: -1, description: -1, amount: -1 })
  const [fix, setFix] = useState(false)
  const results = useRef<HTMLDivElement>(null)
  const [changed, setChanged] = useState<Record<string, string>>({})
  const [cut, setCut] = useState<string[]>([])
  const [error, setError] = useState('')

  function open(text: string) {
    const next = readTable(text)
    setError(next ? '' : 'Nie rozpoznaję tego pliku. Sprawdź, czy to CSV z historią operacji.')
    setTable(next)
    setFix(false)
    setChanged({})
    setCut([])
    if (next) setMapping(guessMapping(next))
  }

  // Po wczytaniu pliku przewijamy od razu do wyniku.
  useEffect(() => {
    results.current?.scrollIntoView({ behavior: 'smooth' })
  }, [table])

  async function onFile(input: HTMLInputElement) {
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    if (file.size > 5_000_000) return setError('Ten plik jest za duży (limit 5 MB).')
    try {
      open(decode(await file.arrayBuffer()))
    } catch {
      setError('Nie udało się odczytać pliku.')
    }
  }

  const mapped = mapping.date >= 0 && mapping.description >= 0 && mapping.amount >= 0
  const options = table ? columnOptions(table) : null
  // Pytamy tylko o te pola, w których naprawdę jest z czego wybierać.
  const choices = options ? FIELDS.filter(([key]) => options[key].length > 1) : []
  const missing = options !== null && FIELDS.some(([key]) => options[key].length === 0)
  const result = table && mapped ? toPayments(table, mapping) : null
  const categoryOf = new Map<string, string>()
  for (const p of result?.payments ?? []) if (!categoryOf.has(p.merchant)) categoryOf.set(p.merchant, changed[p.merchant] ?? categorize(p.description))
  const payments = (result?.payments ?? []).filter((p) => categoryOf.get(p.merchant) !== 'Pomiń')
  const total = payments.reduce((sum, p) => sum + p.grosze, 0)
  const byCategory = CATEGORIES.map((name) => ({ name, sum: payments.filter((p) => categoryOf.get(p.merchant) === name).reduce((s, p) => s + p.grosze, 0) }))
    .filter((c) => c.sum > 0)
    .sort((a, b) => b.sum - a.sum)
  const subscriptions = findSubscriptions(payments).filter((s) => !['Jedzenie', 'Na mieście', 'Transport'].includes(categoryOf.get(s.merchant)!))
  const saved = subscriptions.filter((s) => cut.includes(s.merchant)).reduce((sum, s) => sum + s.monthly * 12, 0)
  const h = (grosze: number) => hours(grosze, rateGrosze)
  const work = (grosze: number) => `${formatHours(h(grosze))} ${hoursWord(h(grosze))}`
  const day = (d: Date) => d.toLocaleDateString('pl-PL')

  return (
    <>
      <section className="panel">
        <h2>Chcesz głębszej analizy?</h2>
        <p>Wgraj plik CSV z banku, a znajdziemy subskrypcje i podwyżki cen.</p>
        <h3>Jak zdobyć plik</h3>
        <ol>
          <li>Najłatwiej na komputerze: zaloguj się na stronie banku.</li>
          <li>Otwórz historię operacji.</li>
          <li>Wybierz ostatnie 3 miesiące lub więcej.</li>
          <li>Kliknij „Pobierz” lub „Eksportuj” i wybierz CSV.</li>
          <li>Wróć tutaj i wskaż pobrany plik.</li>
        </ol>
        <div className="banks">
          {BANKS.map(([name, url]) => <a key={name} href={url} target="_blank" rel="noopener noreferrer">{name} ↗</a>)}
        </div>
        <p className="privacy">🔒 <b>Plik zostaje u Ciebie.</b> Czytamy go tylko w Twojej przeglądarce i nigdzie nie wysyłamy. Nie prosimy o login ani hasło do banku.</p>
        <label className="main-button file">
          Wybierz plik CSV
          <input type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target)} />
        </label>
        <button type="button" className="dark-link" onClick={() => open(sampleCsv())}>Zobacz na przykładzie</button>
        {error && <p role="alert">{error}</p>}
      </section>

      <div ref={results} />

      {table && options && (!mapped || (fix && choices.length > 0)) && (
        <section>
          <h2>{mapped ? 'Popraw kolumny' : 'Pomóż mi odczytać plik'}</h2>
          {missing ? (
            <p role="alert">W tym pliku nie widzę dat, opisów lub kwot. Sprawdź, czy to historia operacji w CSV.</p>
          ) : (
            <div className="columns">
              {choices.map(([key, label]) => (
                <label key={key}>
                  {label}
                  <select value={mapping[key]} onChange={(e) => { setMapping({ ...mapping, [key]: Number(e.target.value) }); setFix(true) }}>
                    <option value={-1} disabled>wybierz</option>
                    {options[key].map((i) => (
                      <option key={i} value={i}>
                        {table.headers[i] || `Kolumna ${i + 1}`} (np. {table.rows.find((r) => r[i])?.[i]?.slice(0, 24)})
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
        </section>
      )}

      {result && (
        payments.length === 0 ? <section><p role="alert">Nie znalazłem żadnych wydatków. Sprawdź, czy kolumny są dobrze wybrane.</p></section> : (
          <>
            <section>
              <p>Od {day(payments[payments.length - 1].date)} do {day(payments[0].date)} to</p>
              <p className="big">{formatHours(h(total))}</p>
              <p className="sub">{hoursWord(h(total))} pracy, czyli {formatZl(total)}</p>
              <p className="note">Pominięte wiersze (wpływy, przelewy własne i inne): {result.skipped}.{result.noMinus && ' W pliku nie ma minusów, więc wszystkie kwoty liczę jako wydatki.'}</p>
              {choices.length > 0 && (
                <button type="button" className="link" onClick={() => setFix(!fix)}>{fix ? 'Ukryj wybór kolumn' : 'Coś się nie zgadza? Popraw kolumny'}</button>
              )}
            </section>

            <section>
              <h2>Na co idą godziny</h2>
              {byCategory.map((c) => (
                <div className="bar" key={c.name}>
                  <div><span>{c.name}</span><b>{work(c.sum)}</b></div>
                  <span style={{ width: `${(c.sum / byCategory[0].sum) * 100}%` }} />
                </div>
              ))}
            </section>

            <section>
              <h2>Subskrypcje</h2>
              {subscriptions.length === 0 && <p>Nie widzę regularnych opłat. Do ich wykrycia potrzeba co najmniej 2 miesięcy.</p>}
              {subscriptions.map((s) => (
                <label className="row" key={s.merchant}>
                  <input type="checkbox" checked={cut.includes(s.merchant)} onChange={() => setCut((list) => (list.includes(s.merchant) ? list.filter((m) => m !== s.merchant) : [...list, s.merchant]))} />
                  <span className="row-name">
                    {s.merchant}
                    {s.previous !== null && <em>Podwyżka: {exactZl(s.previous)} → {exactZl(s.monthly)}</em>}
                  </span>
                  <span className="row-value"><b>{formatZl(s.monthly * 12)}</b><br />{formatHours(h(s.monthly * 12))} h / rok</span>
                </label>
              ))}
              {subscriptions.length > 0 && (
                <div aria-live="polite">
                  <p>Zaznacz, co utniesz. Rocznie odzyskujesz</p>
                  <p className="big money">{formatZl(saved)}</p>
                  <p className="sub">czyli {work(saved)} pracy</p>
                </div>
              )}
            </section>

            <section>
              <details>
                <summary>Popraw kategorie</summary>
                {[...categoryOf].map(([merchant, category]) => (
                  <label className="category" key={merchant}>
                    <span>{merchant}</span>
                    <select value={category} onChange={(e) => setChanged({ ...changed, [merchant]: e.target.value })}>
                      {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  </label>
                ))}
              </details>
            </section>
          </>
        )
      )}
    </>
  )
}
