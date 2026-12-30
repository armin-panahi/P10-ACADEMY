import type { Program } from './execute'

type Exercise = Program & {
  id: string
  title: string
  task: string
  hint: string
  file: 'code' | 'markup' | 'styles'
  passes: (result: { output: string; html: string }, program: Program) => boolean
}

const python = { mode: 'python', file: 'code', markup: '', styles: '' } as const
const web = {
  mode: 'web',
  markup: '<h1>سلام!</h1>',
  styles: 'h1 {\n  color: navy;\n  text-align: center;\n}',
  code: '',
} as const
export const exercises: Exercise[] = [
  {
    ...python,
    id: 'py-sum',
    title: 'جمع دو عدد',
    code: 'a = 2\nb = 3\nprint(a + b)',
    task: 'مقدار دو عدد رو طوری تغییر بده که خروجی برنامه ۱۰ بشه.',
    hint: 'اگه a برابر ۲ باشه، برای رسیدن به ۱۰ باید چند تا بهش اضافه کنی؟',
    passes: ({ output }) => output.trim() === '10',
  },
  {
    ...python,
    id: 'py-loop',
    title: 'شمارش معکوس',
    code: 'for i in range(1, 4):\n    print(i)',
    task: 'در سه خط جدا، اول ۳، بعد ۲ و در آخر ۱ رو چاپ کن.',
    hint: 'ورودی سوم range اندازهٔ گامه. با گام منفی می‌تونی به عقب بشمری.',
    passes: ({ output }) => /^3\r?\n2\r?\n1$/.test(output.trim()),
  },
  {
    ...python,
    id: 'py-even',
    title: 'اعداد زوج',
    code: 'for n in range(1, 9):\n    print(n)',
    task: 'فقط عددهای زوج بین ۱ تا ۸ رو به ترتیب، هر کدوم در یک خط چاپ کن.',
    hint: 'برای عدد زوج، باقیماندهٔ تقسیم بر ۲ صفره. از عملگر % استفاده کن.',
    passes: ({ output }) => output.trim().replaceAll('\r', '') === '2\n4\n6\n8',
  },
  {
    ...web,
    id: 'web-title',
    title: 'تیتر صفحه',
    file: 'markup',
    task: 'متن تیتر h1 رو به «پی‌تن» تغییر بده و پیش‌نمایش رو ببین.',
    hint: 'متن «سلام!» بین برچسب آغاز و پایان تیتر قرار گرفته.',
    passes: ({ html }) => /<h1\b[^>]*>\s*پی‌?تن\s*<\/h1>/i.test(html),
  },
  {
    ...web,
    id: 'web-style',
    title: 'رنگ تیتر',
    file: 'styles',
    task: 'در فایل CSS رنگ متن تیتر h1 رو با نام انگلیسی رنگ سبز تغییر بده.',
    hint: 'مقدار ویژگی color رو از navy به green تغییر بده.',
    passes: ({ html }, { styles }) => {
      // Parse declarations without attaching learner CSS to the academy page.
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(styles)
      let color = ''
      for (const rule of sheet.cssRules) {
        if (rule instanceof CSSStyleRule && rule.selectorText.toLowerCase() === 'h1') {
          color = rule.style.color || color
        }
      }
      return /<h1\b/i.test(html) && color === 'green'
    },
  },
  {
    ...web,
    id: 'web-js',
    title: 'تعامل با صفحه',
    file: 'code',
    code: 'const title = document.querySelector("h1")\nconsole.log(title.textContent)',
    task: 'با جاوااسکریپت متن تیتر رو به «سلام دنیا» تغییر بده و همین عبارت رو در کنسول چاپ کن.',
    hint: 'قبل از دستور چاپ، متن جدید رو با title.textContent = "سلام دنیا" به تیتر بده.',
    passes: ({ html, output }) =>
      /<h1\b[^>]*>\s*سلام دنیا\s*<\/h1>/i.test(html) && output.trim() === 'سلام دنیا',
  },
]
