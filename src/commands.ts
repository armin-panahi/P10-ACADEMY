// A deliberately small language. No JavaScript, expressions, I/O or loops.
export const colors = {
  yellow: ['زرد', 0],
  blue: ['آبی', 174],
  green: ['سبز', 88],
  purple: ['بنفش', 226],
  red: ['قرمز', -43],
  pink: ['صورتی', -79],
} as const

export type Command =
  | { op: 'say'; text: string }
  | { op: 'color'; color: keyof typeof colors }
  | { op: 'move'; x: number }
  | { op: 'jump' }

export type Program = { commands: Command[] } | { error: string; line: number }

export function parseProgram(source: string): Program {
  if (source.length > 700) return { line: 1, error: 'برنامه رو به ۷۰۰ حرف یا کمتر کوتاه کن.' }
  const lines = source.split(/\r?\n/)
  if (lines.length > 12) return { line: 13, error: 'حداکثر ۱۲ خط بنویس.' }
  const commands: Command[] = []
  for (const [index, raw] of lines.entries()) {
    const input = raw.trim()
    if (!input) continue
    const invalid = (error: string) => ({ error, line: index + 1 })
    const parts = /^([a-z]+)\s*\((.*)\)\s*;?$/i.exec(input)
    if (!parts) return invalid('در هر خط یک دستور با پرانتز بنویس، مثل jump().')
    const argument = parts[2]!.trim()
    const value = /^(["'\u201c\u2018«])(.*)(["'\u201d\u2019»])$/u.exec(argument)
    const quoted =
      value &&
      ['""', "''", '“”', '‘’', '«»'].includes(value[1]! + value[3]!) &&
      !value[2]!.includes(value[3]!)
        ? value[2]
        : undefined
    switch (parts[1]!.toLowerCase()) {
      case 'say':
        if (
          !quoted?.trim() ||
          Array.from(quoted).length > 32 ||
          /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(quoted)
        )
          return invalid('یک پیام از ۱ تا ۳۲ حرف داخل گیومه بنویس، مثل say("سلام").')
        commands.push({ op: 'say', text: quoted })
        break
      case 'color': {
        const color = quoted?.toLowerCase()
        if (!color || !Object.hasOwn(colors, color))
          return invalid(
            'نام رنگ رو داخل گیومه بنویس. یکی از yellow، blue، green، purple، red یا pink رو امتحان کن.',
          )
        commands.push({ op: 'color', color: color as keyof typeof colors })
        break
      }
      case 'move': {
        const number = argument
          .replace(/[۰-۹٠-٩]/g, (c) => String(c.charCodeAt(0) & 15))
          .replace('−', '-')
        if (!/^[+-]?\d+$/.test(number) || Math.abs(Number(number)) > 80)
          return invalid('یک عدد صحیح بین منفی ۸۰ و مثبت ۸۰ بنویس، مثل move(30).')
        commands.push({ op: 'move', x: Number(number) })
        break
      }
      case 'jump':
        if (argument) return invalid('داخل پرانتز چیزی ننویس. از jump() استفاده کن.')
        commands.push({ op: 'jump' })
        break
      default:
        return invalid('این دستور رو نمی‌شناسم. از say، color، move یا jump استفاده کن.')
    }
  }
  return commands.length
    ? { commands }
    : { error: 'برای شروع یک دستور بنویس یا از راهنما انتخاب کن.', line: 1 }
}
