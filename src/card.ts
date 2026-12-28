// Rysuje kartę do udostępnienia. Celowo nie ma na niej żadnych złotówek.

export type CardRow = { emoji: string; name: string; percent: number }

const FONT = "'Bricolage Grotesque', system-ui, sans-serif"

export async function drawCard(hoursText: string, word: string, rows: CardRow[]): Promise<Blob> {
  await Promise.all([
    document.fonts.load(`800 100px 'Bricolage Grotesque'`),
    document.fonts.load(`600 40px 'Bricolage Grotesque'`),
  ]).catch(() => undefined)

  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1920
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Brak obsługi rysowania')

  const gradient = ctx.createLinearGradient(0, 0, 700, 1920)
  gradient.addColorStop(0, '#2B35D8')
  gradient.addColorStop(0.52, '#7B1FD6')
  gradient.addColorStop(1, '#C2187A')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 1080, 1920)

  const text = (value: string, x: number, y: number, size: number, weight: number, color = '#FFFFFF', max = 920) => {
    ctx.fillStyle = color
    ctx.font = `${weight} ${size}px ${FONT}`
    ctx.fillText(value, x, y, max)
  }

  text('Na swoje przyjemności', 80, 220, 64, 600)
  text('pracuję rocznie', 80, 300, 64, 600)
  text(hoursText, 70, 700, 380, 800, '#FFD43B')
  text(word, 80, 820, 90, 800)

  const top = rows.slice(0, 6)
  top.forEach((row, i) => {
    const y = 990 + i * 110
    text(row.emoji, 80, y, 56, 400)
    text(row.name, 180, y, 48, 600, '#FFFFFF', 660)
    ctx.textAlign = 'right'
    text(`${row.percent}%`, 1000, y, 48, 800)
    ctx.textAlign = 'left'
  })

  text('A Ty ile?', 80, 1760, 110, 800, '#FFD43B')
  text('Ile godzin życia to kosztowało?', 80, 1850, 40, 600)

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Nie udało się zapisać obrazka'))), 'image/png'),
  )
}
