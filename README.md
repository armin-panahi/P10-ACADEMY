<div align="center">

<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/p10-logo-reverse.svg" />
    <img src="public/p10-logo.svg" width="260" alt="P10 Academy" />
  </picture>
</h1>

**[پی‌تن آکادمی](https://p10academy.ir/) · آموزش برنامه‌نویسی و مدیریت کلاس‌های خصوصی**

A Persian course catalog, membership requests, and private workspaces for teachers and students.

[![Release](https://img.shields.io/github/v/release/armin-panahi/P10-ACADEMY?label=Release&color=142341)](https://github.com/armin-panahi/P10-ACADEMY/releases/latest)
[![CI](https://github.com/armin-panahi/P10-ACADEMY/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/armin-panahi/P10-ACADEMY/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-MIT-b98128)](LICENSE)

[راهنمای پنل](docs/guide.md) · [نصب و اجرا](docs/setup.md) · [هویت بصری](assets/brand/README.md) · [تغییرات نسخه‌ها](CHANGELOG.md) · [English](docs/english.md)

</div>

![داشبورد فارسی با کلاس بعدی، برنامهٔ پیش رو و بدهی‌ها](docs/images/dashboard.png)

<div dir="rtl">

## از برنامه‌ریزی تا تسویه

هر نصب P10 Academy یک حساب خصوصی برای یک مدرس دارد. برای هر دانش‌آموز، زمان هفتگی و شهریه را تعیین کنید. بعد از هر کلاس، وضعیت برگزاری، مبحث تدریس‌شده و تکلیف را ثبت کنید. پنل تعداد جلسات، اعتبار و بدهی را از روی همان اطلاعات محاسبه می‌کند.

| بخش | کاربرد |
| --- | --- |
| [وب‌سایت آکادمی](https://p10academy.ir/) | جست‌وجوی دوره‌ها و مقاله‌ها، انتخاب مسیر، حساب عمومی، تمرین پایتون و توسعهٔ وب |
| مدیریت وب‌سایت | انتشار محتوا، مدیریت حساب‌های عمومی و بررسی آمار از تنظیمات مدرس |
| داشبورد | کلاس‌های امروز، نوبت‌های ثبت‌نشده، تکالیف باز، پیگیری شهریه و خالص دریافتی امروز |
| دانش‌آموزان | اطلاعات تماس، مسیر یادگیری، مجموع ساعات آموزش و پیگیری تکالیف |
| پنل دانش‌آموز | مشاهدهٔ برنامه، تکلیف، پیشرفت و وضعیت مالی خود با کد اختصاصی صادرشده توسط مدرس |
| [دوره‌های ضبط‌شده](docs/guide.md#دورههای-ضبطشده) | بارگذاری خصوصی ویدئو، انتشار برای دانش‌آموزان منتخب، ادامهٔ تماشا و گزارش پیشرفت |
| تقویم شمسی | برنامهٔ روز، هفته و ماه، زمان آزاد، تداخل‌ها و تغییر یک جلسه از برنامهٔ هفتگی |
| امور مالی | تعرفهٔ جلسه‌ای، ساعتی، ماهانه و بسته‌ای، تخفیف، تسویهٔ مرحله‌ای، بازپرداخت، رسید PDF، خروجی CSV و صورت‌حساب |
| تنظیمات | ظاهر تیره یا روشن، رمزساز، پشتیبان رمزدار، نسخه‌های خودکار سرور، بازیابی انتخابی و سطل زبالهٔ ۳۰ روزه |

زمان کلاس‌ها به وقت تهران و مبالغ به تومان هستند. اطلاعات تصاویر این صفحه ساختگی‌اند.

</div>

<details>
<summary>تقویم ماهانه و نمای موبایل</summary>
<br/>
<p align="center">
  <img src="docs/images/calendar.png" width="73%" alt="تقویم ماهانهٔ شمسی" />
  <img src="docs/images/mobile.png" width="22.5%" alt="داشبورد موبایل در حالت تیره" />
</p>
</details>

<details>
<summary>پنل اختصاصی دانش‌آموز با اطلاعات نمونه</summary>

![نمای کلاس بعدی، تکالیف و پیشرفت دانش‌آموز](docs/images/student-portal.png)

</details>

## نصب برنامه و کار آفلاین

روی موبایل یا رایانه، پنل را در مرورگر باز کنید و «نصب روی دستگاه» را بزنید. بعد از ورود، در **تنظیمات ← دسترسی آفلاین** می‌توانید یک نسخهٔ رمزدار از اطلاعات را روی دستگاه شخصی خود نگه دارید. با اتصال دوباره و باز بودن پنل، تغییرات همگام می‌شوند. اگر نسخهٔ سرور هم تغییر کرده باشد، پنل به شما امکان می‌دهد از تغییرات محلی پشتیبان بگیرید.

[راهنمای نصب روی دستگاه و رفع تداخل](docs/guide.md) · [تنظیمات سرور و پیش‌نمایش](docs/setup.md)

## اجرای محلی

با Node.js 24 و npm، دستورهای زیر را اجرا کنید.

```sh
git clone https://github.com/armin-panahi/P10-ACADEMY.git
cd P10-ACADEMY
npm ci
```

از [نمونهٔ تنظیمات](.env.example) یک کپی با نام `.env.local` بسازید. برای `ADMIN_PASSWORD` و `ADMIN_SECRET` دو مقدار تصادفی مستقل تعیین کنید. [راهنمای نصب](docs/setup.md) روش تولید مقادیر و تنظیم فضای ذخیره‌سازی را توضیح می‌دهد.

```sh
npm run build
npm start
```

[نسخهٔ قابل نصب روی این رایانه](http://127.0.0.1:4174/) را روی همان دستگاه باز کنید. ورود اولیه با رمز مدیر انجام می‌شود. هیچ حساب آزمایشی یا رمز آماده‌ای در مخزن وجود ندارد.

## توسعه

برای توسعه از `npm run dev` روی درگاه ۵۱۷۳ استفاده کنید. رابط با React و TypeScript ساخته شده است. Vite در محیط توسعه رابط و API محلی را اجرا می‌کند. در استقرار Vercel، تابع Node.js به فضای خصوصی Vercel Blob متصل می‌شود. اجرای صرف فایل‌های ایستا برای ورود و ذخیرهٔ اطلاعات کافی نیست.

```sh
npm test
npm run build
```

[مشارکت در پروژه](CONTRIBUTING.md) · [گزارش خطا و پیشنهاد](https://github.com/armin-panahi/P10-ACADEMY/issues/new/choose) · [گزارش خصوصی امنیتی](SECURITY.md) · [مجوز MIT](LICENSE)
