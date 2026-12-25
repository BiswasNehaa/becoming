# Becoming

A personal growth tracker for the things you want to do every day: time, habits, learning, reading, food, exercise and reflection. It is built for quick daily logging on a phone and shows your streaks and weekly progress so you can see yourself moving.

You run your own copy. Your data stays in your own database, and each account can only see its own records.

The author's hosted copy is private and invite-only. Accounts there are created by the owner for people they know, and there is no public sign-up. If you want to use Becoming, set up your own copy using the steps below.

## What it does

- **Daily time log:** record the 24 hours of your day in categories you choose, with day navigation and editing for past days.
- **Streaks and consistency:** per-habit streaks and weekly counts, worked out from your time log.
- **Learning and reading:** hours and streaks for what you are learning, and a book tracker with reading sessions and a knowledge vault.
- **Nutrition:** a food log by meal with calories, protein, carbs and fat against your targets, plus water.
- **Health:** steps, exercise, and run details (distance, effort, run/walk intervals, pace).
- **8-week running plan:** a run/walk plan with a start date you can change. You can repeat a week, and "Mark done" opens a pre-filled run for you to save.
- **Reflections:** mood, a quick check-in, what you learned and what to improve.
- **Analysis and calendar:** day, week and month views, and a month calendar.
- **Reminders and Quick log:** reminders, and a page where you paste a structured summary of your day to log it in one go.
- **Your history, kept:** nothing is cleaned up automatically. Download everything as JSON or CSV from the Analysis page.
- **A 4 AM day:** your day runs from 4 AM to 4 AM (Asia/Kolkata), so late-night activity counts toward the day you are still living.

## Tech stack

Vite, React 19, TypeScript, React Router, Tailwind CSS v4 and shadcn/ui. It installs as a PWA, and the layout is designed for phones first.

Every page reads and writes through one interface (`src/lib/store.ts`) with two storage options:

- **Local (default, no setup):** a small Express API (`server/`) writes `data/<collection>.json` on your machine. One machine, no account.
- **Hosted (Supabase):** one table (`records`, see `supabase/schema.sql`) with email and password sign-in and Row Level Security, so each account only sees its own data.

## Run it locally

You need a current LTS version of [Node.js](https://nodejs.org).

```sh
git clone https://github.com/BiswasNehaa/becoming.git
cd becoming
npm install
npm run dev
```

This starts the Vite dev server and the local data API together. Open the address Vite prints. With no `.env.local`, everything is stored in `data/` on your computer.

## Use it on your phone (hosted mode)

To use it from anywhere you need your own Supabase project and your own deployment. **Do not use someone else's deployed copy for your own data:** a deployment is tied to the database it was configured with.

1. Create a free project at [supabase.com](https://supabase.com).
2. In the Supabase dashboard open **SQL Editor > New query**, paste the contents of `supabase/schema.sql`, and run it once.
3. In **Project Settings > API**, copy the **Project URL** and the **anon public** key.
4. Copy `.env.example` to `.env.local` and paste those two values in.
5. Restart `npm run dev`. The app now asks you to sign in, and your data is private to your account.

Never put the Supabase `service_role` key in `.env.local` or anywhere in this project. Only the public anon key belongs here.

### Deploy

Hosted mode must be set up first, because a static host cannot run the local API.

1. Fork or import this repo on [Vercel](https://vercel.com) or [Netlify](https://netlify.com).
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables in that host's project settings.
3. Deploy. `vercel.json` and `public/_redirects` are already included so routes like `/nutrition` and `/reading` work.

In Supabase, set **Authentication > URL Configuration** so the site URL is your deployed address.

### Keep your copy private

If the app is only for you and people you invite, turn off public sign-ups once you have made your own account: in Supabase open **Authentication** and switch off **Allow new users to sign up**. Then add each person yourself under **Authentication > Users > Add user**. Anyone with access to your Supabase project can see the data in it, so only invite people you trust and tell them that.

## Develop

```sh
npm run build          # type-check and build
npm run lint
npm test               # unit tests
npm run test:browser   # browser tests (360px phone layout, light and dark)
```

Notes for contributors:

- Saves send only the records that changed, never a whole collection, so a stale tab cannot wipe your data.
- Dates use the Asia/Kolkata time zone and the 4 AM day boundary. Use the helpers in `src/lib/dates.ts` rather than `new Date()` for a day.
- New fields should be optional so old data keeps loading.
- `npm run test:hosted` is an integration test that needs a local Supabase setup. It only accepts a loopback address.

## Status

The core app is working and in daily use. More is planned, including sleep tracking, body measurements, an energy score, data export and password reset.

## License

[MIT](LICENSE). You are free to use, copy and change this code, including for your own projects, as long as you keep the copyright notice. It comes with no warranty.
