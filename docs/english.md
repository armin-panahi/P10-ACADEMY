# P10 Academy

[فارسی](../README.md) · [Releases](https://github.com/armin-panahi/P10-ACADEMY/releases) · [Security](../SECURITY.md)

P10 Academy is a Persian, single-admin tutoring dashboard. It uses a Jalali calendar, Tehran time and amounts in tomans. The interface is in Persian.

![Teacher dashboard with fictional students](images/dashboard.png)

## Daily workflow

To grant read-only access, open an active student profile and choose **پنل دانش‌آموز**. Issue an individual code and share it privately with the student, separately from the **/?view=student** URL. The portal shows their own schedule, online classes, homework, learning topics and account history. Personal contact details, private learning notes and payment notes are excluded. Rotation, revocation, archiving and full backup restoration invalidate the affected codes and sessions. Student records require an online connection.

Add a student and their weekly time slots. Move individual lessons without changing the series. Only attended lessons count toward teaching hours and fees. A cancelled or missed prepaid lesson carries credit to a later attended class. Allocate partial payments to a lesson or settle older balances first.

Track topics, assignments, progress and private notes in each profile. Export scheduled lessons as ICS, receipts as CSV or an individual statement through the browser print dialog. Calendar exports are snapshots. Reminders require notification permission and an open, unlocked panel. Selecting a reminder opens the calendar.

## Recorded courses

Open **دوره‌ها** in the teacher panel to build a course, arrange lessons and upload private MP4 or WebM videos up to 1 GiB each. Select students, enable **انتشار دوره** and save. Students with active portal access can resume playback and mark lessons complete. Teachers can review completion under **پیشرفت**. This feature requires an internet connection. Keep the original videos separately. The encrypted records export excludes the library and viewing history.

## Installation and offline access

Open the HTTPS site while online. Choose **نصب روی دستگاه** on the login screen or use the browser’s installation menu. On iPhone or iPad, use Safari’s Share menu and choose Add to Home Screen. Under **نصب و به‌روزرسانی** in Settings, check for updates and save open forms before applying an update. The service worker caches public app files and excludes API responses.

On a trusted personal device, sign in from the installed app and enable **دسترسی آفلاین** in Settings with a separate password of at least 12 characters. This password alone unlocks the encrypted local copy offline. Use **قفل برنامه** to lock the app between sessions. Signing out after sync removes the local copy. Clearing site data or losing your offline password can cost you unsent edits.

Reopen and unlock the app after reconnecting. Sync requires a valid server session. Sign in again if prompted and check sync status before switching devices. Account login and security changes require a connection. If both copies changed, choose **بررسی** and export an encrypted local backup before discarding local edits and loading the server copy. Reapply missing edits manually. Restoring a backup replaces the entire dataset.

## Run locally

Use Node.js 24. Run `npm ci`, copy [the environment template](../.env.example) to `.env.local` and set independent values for `ADMIN_PASSWORD` and `ADMIN_SECRET`. Run the following command twice to generate them.

```sh
node -p "require('node:crypto').randomBytes(32).toString('base64url')"
```

Run `npm run dev` and open [the local dashboard](http://127.0.0.1:5173/). Change the initial password in Settings. Keep the authenticator setup key somewhere safe before enabling two-factor login. Local data defaults to `~/.p10-academy/data.json`.

The service worker runs in built versions only. Run `npm run build`, then choose one of these local modes.

- `npm start` serves the [installable app](http://127.0.0.1:4174/) using your existing local file and development login cookie.
- `npm run preview` serves a [test instance](http://127.0.0.1:4173/) with its own session cookie and data file, defaulting to `~/.p10-academy/preview.json`. Use a separate test path for `P10_PREVIEW_DATA_FILE`. It reads development admin settings by default. To use different initial credentials, override `ADMIN_PASSWORD` and `ADMIN_SECRET` in a separate terminal before launching preview.

## Verify and deploy

Vercel builds production from pushes and merges to `main`. A successful production build updates the primary domain automatically. Compare the commit in [GitHub Deployments](https://github.com/armin-panahi/P10-ACADEMY/deployments) with the latest commit on `main`. [GitHub Actions](https://github.com/armin-panahi/P10-ACADEMY/actions/workflows/ci.yml) runs the test suite independently.

Run `npm test` and `npm run build`. Vite builds the React application. Vercel runs the Node.js function at `/api/academy`. Connect a **private** Vercel Blob store and set both admin variables in Production. Isolate preview deployments from production data. Static hosting alone cannot provide authentication or storage.

The server accepts requests up to 4,000,000 bytes. It stores a single private document with conditional writes. The encrypted backup export includes student records, lessons and payments. Restoring it replaces those records while keeping the destination login settings. Folder-based auto-backup requires a supported browser and must be re-enabled after a reload.

[Contributing](../CONTRIBUTING.md) · [MIT license](../LICENSE)
