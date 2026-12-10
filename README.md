# Ask Granthalaya

A calm, contemplative Bhairav sadhna RAG assistant built for Android on top of **Google Gemini Free Tier**, **Turso (libSQL)**, **Vercel Serverless Functions**, and **Expo (React Native)**.

## Repository Structure

- `ingest/` — Python pipeline (`ingest.py`, `benchmark.py`) that parses `rag_ready/`, chunks along headings/paragraphs, embeds with `gemini-embedding-001`, and syncs incrementally to Turso with local SQLite checkpoints.
- `backend/` — Serverless TypeScript API (`/api/ask`, `/api/health`, `/api/categories`) deployed on Vercel. Performs hybrid retrieval (Turso vector + FTS5) and generates grounded answers via Gemini Flash.
- `mobile/` — Expo React Native Android app (`Ask Granthalaya`) with category filters, expandable source citations, local phone chat history, and EAS cloud `.apk` build config.
- `.env.example` — Template for `d:\LLM\.env` (never commit `.env`).

*(Datasets `texts/`, `rag_ready/`, `test_questions/`, and local desktop tools are intentionally excluded via `.gitignore`.)*

---

## 1. Environment Setup

1. Copy `.env.example` to `.env` in `d:\LLM\.env` and fill in:
   - `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com/)
   - `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` from [Turso](https://turso.tech/)
   - `APP_ACCESS_PIN` (any personal PIN you want to require from the phone app)

---

## 2. Ingest Your Dataset (`rag_ready/`)

Whenever you finish updating `d:\LLM\rag_ready`, run:

```powershell
# Preview counts without calling any API
& "d:\LLM\.venv\Scripts\python.exe" ingest\ingest.py --dry-run

# Ingest into Turso (resumable; safe to re-run as rag_ready grows)
& "d:\LLM\.venv\Scripts\python.exe" ingest\ingest.py
```

Tip: You can ingest one folder at a time while testing (e.g., `--category 04_Stotras_With_Meaning`).

---

## 3. Deploy the Backend to Vercel (Free Tier)

```powershell
cd d:\LLM\backend
npx vercel
```

In your Vercel Project Settings → **Environment Variables**, add:
- `GEMINI_API_KEY`
- `GEMINI_CHAT_MODEL` (`gemini-3.5-flash-lite`)
- `GEMINI_EMBED_MODEL` (`gemini-embedding-001`)
- `EMBEDDING_DIM` (`768`)
- `TURSO_DATABASE_URL`
- `TURSO_AUTH_TOKEN`
- `APP_ACCESS_PIN`

Then deploy to production (`npx vercel --prod`) and test `https://your-project.vercel.app/api/health`.

---

## 4. Run & Build the Android App (`mobile/`)

### Live test on your phone via Expo Go
```powershell
cd d:\LLM\mobile
npx expo start
```
Scan the QR code in the **Expo Go** app on Android, open **Setup** in the top-right, paste your Vercel URL and `APP_ACCESS_PIN`, and tap **Test Connection**.

### Build an installable `.apk` in the cloud (no Android Studio needed)
```powershell
cd d:\LLM\mobile
npx eas login
npx eas build -p android --profile preview
```
Download the generated `.apk` link directly onto your Android phone and install it.
