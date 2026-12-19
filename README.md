# KAMLESH TEMP MAIL

temp-mail.org jaisi free temporary-email website — Telegram bot wale hi providers par based.

**Live:** https://kamlesh-temp-mail.onrender.com

## Features
- One-click random address (auto-generates on first visit)
- Copy address, New email, Refresh, Delete
- Inbox list with subjects, senders, dates and auto-detected OTP chips
- Click message → full body + OTP / verification link
- Auto-refresh every 15 seconds
- No signup, no ads
- Works on mobile

## Stack
- Node.js built-in `http` server (zero runtime dependencies)
- `lib/providers.js` — same free no-auth APIs as the Telegram bot:
  **tempboxy** (no expiry, private) → **grabmail** (30 days) → tempmo → throwaway
- Static frontend in `public/` (HTML/CSS/vanilla JS)

## Local
```bash
pnpm install   # optional, koi dependency nahi
pnpm start     # http://localhost:3000
```

## API
| Method | Path | Body | Kaam |
|---|---|---|---|
| POST | `/api/new` | — | naya mailbox |
| POST | `/api/inbox` | `{box}` | messages list |
| POST | `/api/read` | `{box, id}` | poora message |
| POST | `/api/delete` | `{box}` | mailbox delete |
| GET | `/api/health` | — | health check |

Box object browser ke localStorage me rehta hai — server stateless hai.

## Deploy
GitHub repo `kamlesh-sharma0/kamlesh-temp-mail`, branch `main`.
Render web service: build `npm install`, start `node server.js`, plan free, region Singapore.

⚠️ Public/fallback providers par inbox kisi bhi jan ne wale ke liye readable hai.
Sensitive OTP ya bank verification ke liye use na karein.
