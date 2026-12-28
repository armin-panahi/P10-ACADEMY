// The monogram lives on a 100-unit square. Lettering is drawn as outlines
// so the application, installed icon and printed stationery need no font.
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const navy = '#101F3D'
const ivory = '#FFF9EE'
const gold = '#FFB524'
const fold = `<defs>
    <linearGradient id="fold" x1="0" y1="0" x2="0.35" y2="1">
      <stop stop-color="#FFC235"/>
      <stop offset="1" stop-color="#EF9410"/>
    </linearGradient>
  </defs>`

function symbol(ink, mono = false) {
  if (mono) {
    // In one ink the 1 becomes a counter. The outer contour stays intact.
    return `<path fill="${ink}" fill-rule="evenodd" d="M0 22.5 30 0H64C85 0 100 14.5 100 35.5S85 71 64 71H61L40.5 100H11.5L32 71V19L0 43ZM42 24H62C70.5 24 75 28.5 75 35.5S70.5 47 62 47H42Z M0 60 11.5 51.375V100H0Z"/>`
  }
  return `<path fill="${ink}" d="M0 22.5 30 0H64C85 0 100 14.5 100 35.5S85 71 64 71H31V47H62C70.5 47 75 42.5 75 35.5S70.5 24 62 24H31V21L0 44Z"/>
  <path fill="${gold}" d="M0 43 32 19V71H61L40.5 100H11.5V51.375L0 60Z"/>
  <path fill="url(#fold)" d="M0 43 32 19V71L11.5 100V51.375L0 60Z"/>`
}

const a = 'M0 15 6.2 0H10.6L16.8 15H12.6L11.5 12.1H5.2L4.1 15ZM6.4 9H10.3L8.35 3.9Z'
const lettering = `<g transform="translate(121 10)" fill-rule="evenodd">
    <path d="M0 62V0H39C52 0 61 8.6 61 21.5S52 43 39 43H19V62ZM19 16V27H35C39 27 41.5 25 41.5 21.5S39 16 35 16Z"/>
    <path d="M65 13.5 93 -1V62H74.5V24L65 29Z"/>
    <path d="M119 0H146C159.5 0 168 8.5 168 22V40C168 53.5 159.5 62 146 62H119C105.5 62 97 53.5 97 40V22C97 8.5 105.5 0 119 0ZM124 17C119.2 17 116 20.2 116 25V37C116 41.8 119.2 45 124 45H141C145.8 45 149 41.8 149 37V25C149 20.2 145.8 17 141 17Z"/>
    <g transform="translate(0 69)">
      <path d="${a}"/>
      <path transform="translate(25 0)" d="M15.2 4.7 11.6 6.1C11 4.5 9.8 3.3 8 3.3A4 4 0 0 0 8 11.7C9.9 11.7 11.1 10.6 11.7 8.9L15.3 10.3C14.3 13.4 11.5 15.3 7.9 15.3A7.8 7.8 0 0 1 7.9 -.3C11.3 -.3 14.2 1.5 15.2 4.7Z"/>
      <path transform="translate(48.5 0)" d="${a}"/>
      <path transform="translate(74.6 0)" d="M0 0H6.7C11.8 0 15.1 2.9 15.1 7.5S11.8 15 6.7 15H0ZM3.9 3.4V11.6H6.5C9.5 11.6 11.1 10.1 11.1 7.5S9.5 3.4 6.5 3.4Z"/>
      <path transform="translate(99.7 0)" d="M0 0H11.9V3.3H3.9V5.9H11.2V9H3.9V11.7H12V15H0Z"/>
      <path transform="translate(122.3 0)" d="M0 15V0H5L9 9.3 13 0H18V15H14.3V5.9L10.4 15H7.6L3.7 5.9V15Z"/>
      <path transform="translate(149.8 0)" d="M0 0H4.6L8.8 6.5 13 0H17.5L10.7 10.1V15H6.8V10.1Z"/>
    </g>
  </g>`

function svg(content, width = 100, mono = false) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 100" fill="${navy}">
  <title>P10 Academy</title>
  ${mono ? '' : fold + '\n  '}${content}
</svg>
`
}

function tile(scale, radius) {
  // Optical centering compensates for the open lower-right corner.
  const y = (100 - scale) / 2
  return svg(`<rect width="100" height="100" rx="${radius}" fill="${navy}"/>
  <g transform="translate(${y + 1.5} ${y}) scale(${scale / 100})">
    ${symbol(ivory)}
  </g>`)
}

const save = (path, content) => writeFileSync(new URL('../' + path, import.meta.url), content)
mkdirSync(new URL('../assets/brand/', import.meta.url), { recursive: true })
for (const [suffix, ink, mono] of [
  ['', navy, false],
  ['-reverse', ivory, false],
  ['-black', '#000000', true],
  ['-white', '#FFFFFF', true],
]) {
  const path = mono ? 'assets/brand/' : 'public/'
  const mark = symbol(ink, mono)
  save('assets/brand/p10-symbol' + suffix + '.svg', svg(mark, 100, mono))
  save(
    path + 'p10-logo' + suffix + '.svg',
    svg(mark + '\n  <g fill="' + ink + '">' + lettering + '</g>', 289, mono),
  )
}

// Each ICO entry is a complete PNG. A zero width/height stands for 256px.
function ico(images) {
  const header = Buffer.alloc(6 + images.length * 16)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = header.length
  images.forEach((image, i) => {
    const row = 6 + 16 * i
    header[row] = header[row + 1] = image.readUInt32BE(16) % 256
    header.writeUInt16LE(1, row + 4)
    header.writeUInt16LE(32, row + 6)
    header.writeUInt32LE(image.length, row + 8)
    header.writeUInt32LE(offset, row + 12)
    offset += image.length
  })
  return Buffer.concat([header, ...images])
}

const app = tile(65, 23)
const small = tile(74, 22)
save('public/p10-mark.svg', small)
save('assets/brand/p10-app.svg', app)
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  async function render(source, size, opaque = false) {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent('<style>body{margin:0}svg{display:block}</style>' + source)
    return page.screenshot({ omitBackground: !opaque })
  }
  const icons = []
  for (const size of [16, 24, 32, 48, 64, 128, 256]) {
    icons.push(await render(size <= 32 ? small : app, size))
  }
  save('public/favicon.ico', ico(icons.slice(0, 4)))
  save('assets/p10-icon.ico', ico(icons))
  save('public/apple-touch-icon.png', await render(tile(65, 0), 180, true))
  save('public/icon-maskable-512.png', await render(tile(55, 0), 512, true))
  save('public/icon-192.png', await render(app, 192))
  const icon = await render(app, 512)
  save('public/icon-512.png', icon)
  save('assets/p10-icon.png', icon)
} finally {
  await browser.close()
}
