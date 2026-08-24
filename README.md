# avidxchange-kiosk

Portrait **1080×1920** conference booth kiosk for [AvidXchange](https://www.avidxchange.com/) — photo plus lead capture.

First screen is the booth (live camera + attract overlay), not a marketing landing page.

Event name / date / venue were **not provided**. UI copy uses the generic placeholder **AvidXchange Conference** so it is easy to swap.

## Flow

1. Attract overlay on the live camera  
2. 5-second countdown capture (9:16)  
3. Lead form (name, work email, company, optional title/phone, consent)  
4. AI portrait (`/api/banana`) — OpenAI, Gemini fallback  
5. Email delivery (`/api/send-photo`) + QR (`/claim`)

Brand colors sampled from the official avidxchange.com wordmark: navy `#082C54`, cobalt `#1C84FC`.

## Local

```bash
npm install
npx vercel dev
```

Camera requires HTTPS or localhost.

## API

| Path | Role |
| --- | --- |
| `GET /api/health` | Liveness |
| `POST /api/banana` | AI image generation |
| `POST /api/lead` | Lead capture |
| `POST /api/send-photo` | Guest email with portrait |

## Env names

Copy onto the Vercel project from the closest photo+lead kiosk. Never commit values.

- `OPENAI_API_KEY`
- `OPENAI_IMAGE_MODEL`
- `OPENAI_IMAGE_SIZE`
- `OPENAI_IMAGE_QUALITY`
- `GEMINI_API_KEY`
- `GMAIL_USER`
- `GOOGLE_APP_PASSWORD`
- `WYZER_GMAIL_USER`
- `WYZER_APP_PASSWORD`
- `FROM_NAME`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_BUCKET`

Optional Supabase tables (create if missing): `kiosk_photos`, `kiosk_leads`.

## Human gaps

- Real conference name, date, and venue
- Confirm `FROM_NAME` and whether follow-up copy is approved
- Supabase table/bucket provisioning if QR persistence is required
