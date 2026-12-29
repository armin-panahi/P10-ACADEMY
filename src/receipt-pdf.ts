import { fa } from './dates'

export type ReceiptRow = { label: string; value: string; ltr?: boolean; number?: string }
export type ReceiptData = {
  title: string
  number: string
  amount: string
  sections: { title: string; rows: ReceiptRow[] }[]
}

const width = 744
const height = 1052
const margin = 48
const end = width - margin
const navy = '#142442'
const amber = '#f9af24'
const gray = '#485871'
const font = (size: number, weight = 500) =>
  weight + ' ' + size + 'px "Vazirmatn Variable", Tahoma, sans-serif'

// Use the browser's own shaping and local Persian fonts for the direct
// download. Only JPEG bytes enter the PDF, never interpolated user text.
// Browser printing remains available for selectable text and large reports.
function makeDocument(images: Blob[], name: string) {
  const chunks: BlobPart[] = []
  const offsets = [0]
  let length = 0
  function write(value: string | Blob) {
    // All PDF instructions below are ASCII, with LF line endings.
    length += typeof value === 'string' ? value.length : value.size
    chunks.push(value)
  }
  function object(id: number, body: string) {
    offsets[id] = length
    write(id + ' 0 obj\n' + body + '\n')
  }
  write('%PDF-1.4\n')
  object(1, '<< /Type /Catalog /Pages 2 0 R >>\nendobj')
  const refs = images.map((_, i) => 3 + i * 3 + ' 0 R').join(' ')
  object(2, '<< /Type /Pages /Count ' + images.length + ' /Kids [' + refs + '] >>\nendobj')
  images.forEach((image, i) => {
    const n = 3 + i * 3
    object(
      n,
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ' +
        (n + 1) +
        ' 0 R /Resources << /XObject << /PageImage ' +
        (n + 2) +
        ' 0 R >> >> >>\nendobj',
    )
    const command = 'q 595 0 0 842 0 0 cm /PageImage Do Q\n'
    object(n + 1, '<< /Length ' + command.length + ' >>\nstream\n' + command + 'endstream\nendobj')
    object(
      n + 2,
      '<< /Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 ' +
        '/Width ' +
        width * 2 +
        ' /Height ' +
        height * 2 +
        ' /Filter /DCTDecode /Length ' +
        image.size +
        ' >>\nstream',
    )
    write(image)
    write('\nendstream\nendobj\n')
  })
  const xref = length
  write('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n')
  for (const offset of offsets.slice(1)) write(String(offset).padStart(10, '0') + ' 00000 n \n')
  write('trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n')
  return new File(chunks, name + '.pdf', { type: 'application/pdf' })
}

function lines(ctx: CanvasRenderingContext2D, value: string, limit: number) {
  const parts: string[] = []
  let line = ''
  for (const word of value.split(/\s+/)) {
    if (line && ctx.measureText(line + ' ' + word).width > limit) {
      parts.push(line)
      line = ''
    }
    if (line) line += ' '
    for (const character of word) {
      if (ctx.measureText(line + character).width > limit) {
        parts.push(line)
        line = ''
      }
      line += character
    }
  }
  parts.push(line)
  return parts
}

export async function receiptPdf(data: ReceiptData, signal: AbortSignal) {
  const logo = new Image()
  logo.src = '/p10-logo.svg'
  await Promise.all([logo.decode(), document.fonts.load(font(17), 'تومان ۱۲۳ P10')])
  const canvas = document.createElement('canvas')
  canvas.width = width * 2
  canvas.height = height * 2
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.scale(2, 2)
  const pages: Blob[] = []
  let y = 0
  function line(
    text: string,
    x: number,
    at: number,
    size: number,
    right = true,
    color = navy,
    weight = 500,
    ltr = false,
  ) {
    ctx!.font = font(size, weight)
    ctx!.fillStyle = color
    ctx!.textAlign = right ? 'right' : 'left'
    ctx!.direction = ltr ? 'ltr' : 'rtl'
    ctx!.fillText(text, x, at)
  }
  function begin() {
    if (signal.aborted || pages.length >= 100) throw new Error('Use browser printing')
    ctx!.fillStyle = '#fff'
    ctx!.fillRect(0, 0, width, height)
    ctx!.fillStyle = amber
    ctx!.fillRect(0, 0, width, 9)
    ctx!.drawImage(logo, margin, 47, 160, (160 * 100) / 289)
    line(data.title, end, 70, 27, true, navy, 850)
    line(data.number, end, 101, 16, true, gray, 600, true)
    y = 130
    if (pages.length === 0) {
      ctx!.fillStyle = navy
      ctx!.fillRect(margin, y, width - margin * 2, 74)
      line('مبلغ تراکنش', end - 20, y + 46, 19, true, '#ffffff', 650)
      line(data.amount, margin + 20, y + 48, 25, false, '#ffdc88', 800)
      y += 84
    }
  }
  async function finish() {
    line('صفحهٔ ' + fa(pages.length + 1), end, height - 33, 14, true, gray)
    line('P10 Academy', margin, height - 33, 14, false, gray, 600, true)
    const image = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.94))
    if (!image || image.type !== 'image/jpeg') throw new Error('JPEG unavailable')
    pages.push(image)
  }
  begin()
  for (const section of data.sections) {
    let heading = true
    for (const row of section.rows) {
      ctx.font = font(17)
      const labels = lines(ctx, row.label, 320)
      ctx.font = font(17, 700)
      const values = lines(ctx, row.value, 300)
      const rowHeight = Math.max(labels.length + (row.number ? 1 : 0), values.length) * 26 + 12
      if (y + rowHeight + (heading ? 51 : 0) > height - 64) {
        await finish()
        begin()
        heading = true
      }
      if (heading) {
        line(section.title, end, y + 36, 19, true, navy, 800)
        y += 51
        heading = false
      }
      labels.forEach((s, i) => line(s, end, y + 25 + i * 26, 17, true, gray))
      if (row.number) line(row.number, end, y + 25 + labels.length * 26, 15, true, gray, 500, true)
      values.forEach((s, i) => line(s, margin, y + 25 + i * 26, 17, false, navy, 700, row.ltr))
      y += rowHeight
      ctx.fillStyle = '#dee2ea'
      ctx.fillRect(margin, y - 1, width - margin * 2, 1)
    }
  }
  await finish()
  return makeDocument(pages, data.number)
}
