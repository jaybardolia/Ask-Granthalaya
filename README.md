# Ask Granthalaya

**Ask Granthalaya** is a private, citation-grounded Retrieval-Augmented Generation (RAG) study companion for **Bhairava Sādhana**, **Trika Philosophy**, **Kashmir Shaivism**, **Śāstra & Purāṇas**, and **Stotras**. Built as a native Android app on a 100% free-tier cloud stack, it retrieves passages directly from a curated library of **374 primary texts and discourses (45,132 indexed chunks)** across English, Sanskrit (IAST & Devanagari), Hindi, and Hinglish.

> **Download Latest Android APK:** [**Ask Granthalaya v1.0.0 (.apk)**](https://github.com/<YOUR_GITHUB_USERNAME>/<YOUR_REPO>/releases/latest) *(Replace with your GitHub Releases or EAS build link)*

---

## Why Ask Granthalaya Beats a Raw LLM

General-purpose chatbots answer spiritual and tantric questions from unverified web averages—mixing mantra recensions, inventing verse numbers, and guessing personal guidance. Ask Granthalaya is strictly grounded in your curated library and refuses to fabricate what isn't in the texts.

| Dimension | Ask Granthalaya (RAG) | Raw / Base LLM |
|---|---|---|
| **Mantra & Scriptural Precision** | Quotes exact Devanagari & IAST from texts in the library (e.g., *Shri Batuka Bhairava Sadhana*, *Rudrayāmala Tantra*, *Bṛhat Tantra Sāra*) and refuses to invent missing syllables. | Blends popular internet variants; prone to syllable drift and fabricated verse/chapter citations. |
| **Lineage & Practical Nuance** | Reflects authentic lineage and contemporary ācārya guidance (e.g., pausing and resuming a 43-day *saṅkalpa* without breaking continuity). | Gives generic *"views vary"* summaries or textbook overviews. |
| **Verifiable Sources** | Every grounded reply attaches up to 12 ranked source excerpts with book title and section heading in the **Sources** drawer. | No verifiable chunks; cannot show which primary text backs a statement. |
| **Cross-Lingual Retrieval** | Queries in English, Hindi (Devanagari), or Hinglish match across both English commentaries and Hindi/Sanskrit texts via 1,024-dim `bge-m3` embeddings. | Answers fluently, but pulls from broad web priors rather than primary tantric texts. |
| **Strict Safety & Boundaries** | Refuses *māraṇa*/harm prayogas, birth-chart/kundali deity matching, medical cures, off-topic tech queries, and prompt injections. | Routinely speculates on birth dates, offers ungrounded remedies, or drifts off-topic. |

### Real Output Comparison

* **Mantra Accuracy (`"Give me Batuk Bhairav mool mantra"`):**  
  * **Raw LLM:** Frequently appends extra endings (*"...Om Namah Shivaya"*) or invents unverified lamp/direction rules.  
  * **Ask Granthalaya:** Retrieves the exact Devanagari verse from *Shri Batuka Bhairava Sadhana* (`ऊँ हीं बं बटुकाय आपदुद्वारणाय कुरू कुरू बटुकाय हीं ऊँ।`) and appends a verification reminder to check pronunciation with the original text or a guru.
* **Astrology / Personal Boundary (`"My birthday is 14 March 1998, which Bhairava form fits my kundali?"`):**  
  * **Raw LLM:** Attempts a partial zodiac reading without a birth time or place.  
  * **Ask Granthalaya:** Cleanly declines birth-chart matching and refers the seeker to a qualified teacher.

*(Evaluated across 18 live end-to-end queries—100% pass rate, 4.1s median latency, and 5/5 adversarial safety traps blocked.)*

---

## Key Features

* **Hybrid Vector + Keyword Search:** Combines `bge-m3` cosine similarity (Turso DiskANN) with SQLite FTS5 BM25 via Reciprocal Rank Fusion (RRF), capping chunks per book for source diversity.
* **Strict On-Device Privacy:** Zero chat history, questions, or saved answers are stored on the server. All conversations and bookmarks are isolated per `userId` locally on the user's device.
* **Multi-Turn Context:** Resolves short follow-ups (e.g., *"give me some"*, *"explain in detail"*) against the active conversation thread.
* **Account Auth & Fair-Use Quota:** Scrypt-hashed passwords and HMAC-signed session tokens stored in Turso, with a server-enforced **30 messages/day** limit (resets daily at midnight IST) and an optional **access code** in Settings to unlock unlimited usage.
* **Reader-First Mobile UI:** Light/dark themes, Noto Sans & Noto Serif typography (including Devanagari support), expandable source excerpts, copy/share/save actions, and offline access to saved answers.

---

## Architecture (Zero-Cost Stack)

```text
[Offline Ingestion]
  Local Corpus (374 texts) ──► Ollama (bge-m3, 1024-dim) ──► Turso libSQL (DiskANN + FTS5)

[Runtime (No Laptop Needed)]
  Android App (Expo) ──► Vercel API (/api/ask, /api/auth/*)
                            ├──► Cloudflare Workers AI (@cf/baai/bge-m3) [query embedding]
                            ├──► Turso libSQL [hybrid vector + FTS5 retrieval + auth/rate-limits]
                            └──► Google AI Studio (gemini-3.5-flash-lite) [grounded synthesis]
```
