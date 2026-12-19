# KAMLESH TEMP MAIL

temp-mail.org jaisi free temporary-email website — Telegram bot wale hi providers par based.

**Live:** https://kamlesh-temp-mail.onrender.com

## Features
### 📧 Temp Email
- One-click random address (auto-generates on first visit)
- Copy address, New email, Refresh, Delete
- Inbox list with subjects, senders, dates and auto-detected OTP chips
- Click message → full body + OTP / verification link
- Auto-refresh every 15 seconds
- No signup, no ads
- Works on mobile

### 📱 Temp Number (free, public shared)
- Country select → **fresh-only** number (0 SMS, auto-switch to another country if needed) → live SMS inbox with code chips
- Badge dikhata hai `FRESH · 0 SMS` ya `provider · N SMS`
- Sources: `getvirtualphonenumber.com/api/v1` (primary), `onlinesim.io/api/getFreeList` (fallback)
- Auto-refresh every 15 seconds

> ⚠️ Public/shared inboxes — **koi bhi** messages dekh sakta hai. Codes 30 min ke baad
> partly masked ho jaate hain. Sirf testing/privacy ke liye; bank, payment, ya important
> accounts ke liye **nahi**. Kai services VoIP/virtual numbers block karti hain.
> Is feature ka matlab third-party verification bypass karna **nahi** hai.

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
| POST | `/api/sms/countries` | — | free number countries |
| POST | `/api/sms/number` | `{country}` | random public number |
| POST | `/api/sms/inbox` | `{number}` | SMS list + codes |

Box object browser ke localStorage me rehta hai — server stateless hai.

## Deploy
GitHub repo `kamlesh-sharma0/kamlesh-temp-mail`, branch `main`.
Render web service: build `npm install`, start `node server.js`, plan free, region Singapore.

⚠️ Public/fallback providers par inbox kisi bhi jan ne wale ke liye readable hai.
Sensitive OTP ya bank verification ke liye use na karein.
