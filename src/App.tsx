import { useEffect, useRef, useState } from 'react'
import { drawCard } from './card'
import Deep from './Deep'
import { START_EXPENSES, formatHours, formatZl, hours, hoursWord, parseNumber, sumGrosze, yearlyGrosze } from './logic'
import type { Expense, Period } from './logic'

/** Liczba, która płynnie "nabija się" do nowej wartości. */
function useCountUp(target: number): number {
  const [value, setValue] = useState(0)
  const current = useRef(0)
  useEffect(() => {
    const from = current.current
    const start = performance.now()
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500
    let frame = requestAnimationFrame(function step(now) {
      const t = duration ? Math.min(1, Math.max(0, (now - start) / duration)) : 1
      // Na końcu bierzemy dokładny cel, inaczej zostaje ułamek i widać "<1".
      current.current = t < 1 ? from + (target - from) * (1 - (1 - t) ** 3) : target
      setValue(current.current)
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [target])
  return value
}

export default function App() {
  const [rate, setRate] = useState('30')
  const [salaryMode, setSalaryMode] = useState(false)
  const [salary, setSalary] = useState('5000')
  const [monthHours, setMonthHours] = useState('168')
  const [expenses, setExpenses] = useState<Expense[]>(START_EXPENSES)
  const [cut, setCut] = useState<string[]>([])
  const [newName, setNewName] = useState('')
  const [newPrice, setNewPrice] = useState('')
  const [newTimes, setNewTimes] = useState('1')
  const [newPeriod, setNewPeriod] = useState<Period>('miesiac')
  const [deep, setDeep] = useState(false)
  const [card, setCard] = useState<{ url: string; blob: Blob } | null>(null)
  const [error, setError] = useState('')

  const workHours = parseNumber(monthHours)
  const rateGrosze = salaryMode
    ? workHours > 0 ? (parseNumber(salary) * 100) / workHours : 0
    : parseNumber(rate) * 100

  const selected = expenses.filter((e) => e.selected && yearlyGrosze(e) > 0)
  const total = sumGrosze(selected)
  const totalHours = hours(total, rateGrosze)
  const saved = sumGrosze(selected.filter((e) => cut.includes(e.id)))
  const savedHours = hours(saved, rateGrosze)
  const shownHours = useCountUp(totalHours)
  const ready = totalHours > 0

  // Po zmianie danych stara karta jest nieaktualna.
  useEffect(() => setCard(null), [rate, salary, monthHours, salaryMode, expenses])
  useEffect(() => () => { if (card) URL.revokeObjectURL(card.url) }, [card])

  function update(id: string, change: Partial<Expense>) {
    setExpenses((list) => list.map((e) => (e.id === id ? { ...e, ...change } : e)))
  }

  function addOwn() {
    const name = newName.trim()
    if (!name || !parseNumber(newPrice) || !parseNumber(newTimes)) return
    setExpenses((list) => [
      ...list,
      { id: crypto.randomUUID(), emoji: '✨', name, price: newPrice.trim(), times: newTimes.trim(), period: newPeriod, selected: true },
    ])
    setNewName('')
    setNewPrice('')
    setNewTimes('1')
  }

  async function makeCard() {
    setError('')
    const rows = [...selected]
      .sort((a, b) => yearlyGrosze(b) - yearlyGrosze(a))
      .map((e) => ({ emoji: e.emoji, name: e.name, percent: Math.round((yearlyGrosze(e) / total) * 100) }))
    try {
      const blob = await drawCard(formatHours(totalHours), `${hoursWord(totalHours)} w roku`, rows)
      setCard({ blob, url: URL.createObjectURL(blob) })
    } catch {
      setError('Nie udało się przygotować karty. Spróbuj w innej przeglądarce.')
    }
  }

  const file = card ? new File([card.blob], 'moje-godziny.png', { type: 'image/png' }) : null
  const canShare = !!file && !!navigator.canShare?.({ files: [file] })

  return (
    <main>
      <h1>Ile godzin życia to kosztowało?</h1>

      <section>
        {salaryMode ? (
          <div className="fields">
            <label>
              Wypłata na rękę (zł/mies.)
              <input inputMode="decimal" value={salary} onChange={(e) => setSalary(e.target.value)} />
            </label>
            <label>
              Godziny w miesiącu
              <input inputMode="decimal" value={monthHours} onChange={(e) => setMonthHours(e.target.value)} />
            </label>
          </div>
        ) : (
          <label className="rate">
            Zarabiam
            <input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
            zł za godzinę
          </label>
        )}
        <button type="button" className="link" onClick={() => setSalaryMode(!salaryMode)}>
          {salaryMode ? 'Wolę wpisać stawkę' : 'Nie znam swojej stawki'}
        </button>
      </section>

      <section>
        <h2>Stuknij, za co płacisz</h2>
        <div className="tiles">
          {expenses.map((e) => (
            <button type="button" key={e.id} className="tile" aria-pressed={e.selected} onClick={() => update(e.id, { selected: !e.selected })}>
              <span className="tile-top">
                <span aria-hidden="true">{e.emoji}</span>
                <span aria-hidden="true">{e.selected ? '✓' : '+'}</span>
              </span>
              <b>{e.name}</b>
              <small>{e.price || '0'} zł, {e.times || '0'}× {e.period === 'tydzien' ? 'w tygodniu' : 'w miesiącu'}</small>
            </button>
          ))}
        </div>
        <form className="add" onSubmit={(e) => { e.preventDefault(); addOwn() }}>
          <input className="add-name" aria-label="Nazwa własnego wydatku" placeholder="Coś innego? Wpisz nazwę" maxLength={30} value={newName} onChange={(e) => setNewName(e.target.value)} />
          <label>
            Kwota (zł)
            <input inputMode="decimal" placeholder="np. 40" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} />
          </label>
          <label>
            Ile razy
            <input inputMode="numeric" value={newTimes} onChange={(e) => setNewTimes(e.target.value)} />
          </label>
          <label>
            Jak często
            <select value={newPeriod} onChange={(e) => setNewPeriod(e.target.value as Period)}>
              <option value="miesiac">w mies.</option>
              <option value="tydzien">w tyg.</option>
            </select>
          </label>
          <button type="submit" disabled={!newName.trim() || !parseNumber(newPrice) || !parseNumber(newTimes)}>Dodaj</button>
        </form>
      </section>

      <section aria-live="polite">
        <p>Pracujesz na to</p>
        <p className="big">{formatHours(shownHours)}</p>
        <p className="sub">{hoursWord(totalHours)} w roku, czyli {formatZl(total)}</p>
        {rateGrosze === 0 && <p>Wpisz stawkę większą od zera.</p>}
      </section>

      {expenses.some((e) => e.selected) && (
        <section>
          <details>
            <summary>Popraw ceny</summary>
            {expenses.filter((e) => e.selected).map((e) => (
              <div className="edit" key={e.id}>
                <span>{e.emoji} {e.name}</span>
                <input aria-label={`${e.name}: cena w zł`} inputMode="decimal" value={e.price} onChange={(ev) => update(e.id, { price: ev.target.value })} />
                <span>zł ×</span>
                <input aria-label={`${e.name}: ile razy`} inputMode="numeric" value={e.times} onChange={(ev) => update(e.id, { times: ev.target.value })} />
                <select aria-label={`${e.name}: okres`} value={e.period} onChange={(ev) => update(e.id, { period: ev.target.value as Period })}>
                  <option value="tydzien">/ tydz.</option>
                  <option value="miesiac">/ mies.</option>
                </select>
              </div>
            ))}
          </details>
        </section>
      )}

      {ready && (
        <section>
          <h2>A co jeśli to utnę?</h2>
          {selected.map((e) => (
            <label className="row" key={e.id}>
              <input type="checkbox" checked={cut.includes(e.id)} onChange={() => setCut((ids) => (ids.includes(e.id) ? ids.filter((id) => id !== e.id) : [...ids, e.id]))} />
              <span aria-hidden="true">{e.emoji}</span>
              <span className="row-name">{e.name}</span>
              <span className="row-value">
                <b>{formatZl(yearlyGrosze(e))}</b>
                <br />
                {formatHours(hours(yearlyGrosze(e), rateGrosze))} h
              </span>
            </label>
          ))}
          <div aria-live="polite">
            <p>Rocznie odzyskujesz</p>
            <p className="big money">{formatZl(saved)}</p>
            <p className="sub">czyli {formatHours(savedHours)} {hoursWord(savedHours)} pracy</p>
          </div>
        </section>
      )}

      {ready && (
        <section>
          <button type="button" className="main-button" onClick={makeCard}>Pokaż moją kartę</button>
          {error && <p role="alert">{error}</p>}
          {card && file && (
            <div className="card">
              <img src={card.url} alt={`Karta: ${formatHours(totalHours)} ${hoursWord(totalHours)} w roku`} />
              {canShare && (
                <button type="button" className="main-button" onClick={() => navigator.share({ files: [file] }).catch(() => undefined)}>Wyślij znajomym</button>
              )}
              <a className="main-button" href={card.url} download="moje-godziny.png">Zapisz obrazek</a>
            </div>
          )}
        </section>
      )}
      {deep ? (
        <Deep rateGrosze={rateGrosze} />
      ) : (
        <section>
          <button type="button" className="main-button" onClick={() => setDeep(true)}>Zrób głębszą analizę</button>
        </section>
      )}
    </main>
  )
}
