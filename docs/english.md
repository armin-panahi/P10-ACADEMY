# P10 Academy

[فارسی](../README.md) · [Releases](https://github.com/armin-panahi/P10-ACADEMY/releases) · [Security](../SECURITY.md)

P10 Academy is a Persian, single-admin tutoring dashboard. It uses a Jalali calendar, Tehran time and amounts in tomans. The interface is in Persian.

![Teacher dashboard with fictional students](images/dashboard.png)

## Daily workflow

Add a student and their weekly time slots. Move individual lessons without changing the series. Only attended lessons count toward teaching hours and fees. A cancelled or missed prepaid lesson carries credit to a later attended class. Allocate partial payments to a lesson or settle older balances first.

Track topics, assignments, progress and private notes in each profile. Export scheduled lessons as ICS, receipts as CSV or an individual statement through the browser print dialog. Calendar exports are snapshots. Reminders require an open panel and browser permission.

## Run locally

Use Node.js 24. Run `npm ci`, copy [the environment template](../.env.example) to `.env.local` and set independent values for `ADMIN_PASSWORD` and `ADMIN_SECRET`. Run the following command twice to generate them.

```sh
node -p "require('node:crypto').randomBytes(32).toString('base64url')"
```

Run `npm run dev` and open [the local dashboard](http://127.0.0.1:5173/). Change the initial password in Settings. Keep the authenticator setup key somewhere safe before enabling two-factor login. Local data defaults to `~/.p10-academy/data.json`.

## Verify and deploy

Run `npm test` and `npm run build`. Vite builds the React application. Vercel runs the Node.js function at `/api/academy`. Connect a **private** Vercel Blob store and set both admin variables in Production. Isolate preview deployments from production data. Static hosting alone cannot provide authentication or storage.

The server accepts requests up to 4,000,000 bytes. It stores a single private document with conditional writes. The encrypted backup export includes student records, lessons and payments. Restoring it replaces those records while keeping the destination login settings. Folder-based auto-backup requires a supported browser and must be re-enabled after a reload.

[Contributing](../CONTRIBUTING.md) · [MIT license](../LICENSE)
