import type { Program } from '../lab/execute'
import type { Project } from './main'

type Sample = Pick<Program, 'code'> & Partial<Pick<Program, 'markup' | 'styles'>> & { hint: string }
export const samples: Record<Project['slug'], Sample> = {
  guess: {
    hint: 'عددی از ۱ تا ۱۰۰ حدس بزن. مقدار guess از ورودی می‌آد و secret عدد پنهانه. پیام‌های برنامه رو عوض کن.',
    code: `if guess == secret:
    print("درست حدس زدی!")
elif guess < secret:
    print("عدد بزرگ‌تری انتخاب کن.")
else:
    print("عدد کوچک‌تری انتخاب کن.")

print("تعداد حدس‌ها", tries)`,
  },
  calculator: {
    hint: 'دو عدد و عملگر رو انتخاب کن. ورودی‌های a و b و op به کد می‌رسن. می‌تونی خروجی رو با Math.round گرد کنی.',
    code: `function calculate(a, b, op) {
  if (op === "+") return a + b
  if (op === "-") return a - b
  if (op === "*") return a * b
  if (b === 0) return "تقسیم بر صفر ممکن نیست"
  return a / b
}

console.log(calculate(a, b, op))`,
  },
  tic: {
    hint: 'هر نفر به نوبت یک خانه رو انتخاب کنه. تابع winner رو تغییر بده و نتیجه رو آزمایش کن. board فهرست ۹ خانه‌ست.',
    code: `function winner(board) {
  const lines = [
    [0,1,2], [3,4,5], [6,7,8],
    [0,3,6], [1,4,7], [2,5,8],
    [0,4,8], [2,4,6]
  ]
  for (const [a, b, c] of lines) {
    if (board[a] &&
        board[a] === board[b] &&
        board[a] === board[c]) {
      return board[a]
    }
  }
  return board.includes("") ? "" : "draw"
}

console.log(winner(board))`,
  },
  chart: {
    hint: 'بین ۲ تا ۷ عدد از ۰ تا ۱۰۰ بنویس. برنامه فهرست values رو مرتب می‌کنه. به جای sorted(values) از values استفاده کن و تفاوت دو نمودار رو ببین.',
    code: `bars = sorted(values)
print(bars)`,
  },
  profile: {
    hint: 'نام و مهارت روی کارت رو در HTML عوض کن. برای تغییر رنگ و اندازهٔ کارت به فایل CSS برو.',
    markup: `<section>
  <b>پ</b>
  <h2>برنامه‌نویس خلاق</h2>
  <p>طراح وب و علاقه‌مند به بازی‌سازی</p>
  <span>HTML + CSS</span>
</section>`,
    styles: `body {
  background: #f3eeff;
  text-align: center;
}
section {
  max-width: 280px;
  margin: 24px auto;
  padding: 20px 12px;
  border-radius: 22px;
  background: white;
}
b {
  display: inline-block;
  background: #673ecd;
  color: white;
  border-radius: 50%;
  font-size: 30px;
  line-height: 64px;
  width: 64px;
}
h2 { margin: 12px auto 0; }
p { font-size: 14px; }
span { color: #673ecd; }`,
    code: '',
  },
  portfolio: {
    hint: 'داخل HTML بخش تازه‌ای برای معرفی یکی از پروژه‌هات بساز. رنگ پس‌زمینه و فاصله‌ها رو در CSS تنظیم کن.',
    markup: `<header>دفتر پروژه‌های من</header>
<main>
  <h2>سلام، من طراح وبم!</h2>
  <p>دوست دارم با کدنویسی، ایده‌هام رو بسازم.</p>
  <h3>پروژه‌های من</h3>
  <article>بازی حدس عدد</article>
  <article>کارت پروفایل</article>
</main>`,
    styles: `body { margin: 0; }
header {
  background: #122244;
  color: #ffca36;
  font-weight: bold;
  padding: 12px 20px;
}
main { padding: 0 20px; }
h2 {
  font-size: 20px;
  margin-bottom: 0;
}
p { font-size: 14px; }
h3 { margin-bottom: 8px; }
article {
  padding: 8px 12px;
  margin-bottom: 6px;
  border-radius: 10px;
  background: #fff1de;
}`,
    code: '',
  },
}
