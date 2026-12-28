<div align="center">

# BriefReady
### Evidence-First, Zero-Assumption Project Brief Reviewer

**Turn messy client WhatsApp chats & emails into quote-verified, editable briefs—without inventing assumptions.**

[![Tests](https://img.shields.io/badge/tests-7%2F7%20passing-B8EC6A?style=for-the-badge&labelColor=1E1E1B)](./backend/tests)
[![Build](https://img.shields.io/badge/build-TypeScript%20%2B%20Vite%206-2563EB?style=for-the-badge&labelColor=1E1E1B)](./package.json)
[![Team](https://img.shields.io/badge/Team-Limitless-FDE068?style=for-the-badge&labelColor=1E1E1B)](#team-limitless)

*Built for HackTheFuture (BuildX) — Round 2: The Build*

</div>

---

## Why BriefReady?

Freelancers and small teams lose hours—and take on unpaid rework—when projects start with vague messages like:
> *"Hey! Build a modern website quickly for our dental clinic. Launch ASAP."*

Generic AI tools make this worse by silently **inventing** a 5-page scope or a 2-week deadline. **BriefReady enforces an Evidence-First, Zero-Assumption Rule:** every `Confirmed` or `Unclear` point must link to an **exact verbatim quote** from the client's message, and every unresolved decision stays locked as **`To be confirmed`**.

---

## Architecture: Two-Stage Quote Verification Pipeline

```mermaid
flowchart LR
  A["Client Message<br/>(Immutable Original)"] --> B["Stage 1: Extract<br/>LLM JSON Schema / Clause Parser"]
  B --> C["Stage 2: Guardrail<br/>verifyQuote() + Vague/Hedging Check"]
  C -->|"Quote Not Verbatim / Vague"| D["Auto-Downgrade<br/>to Unclear"]
  C -->|"Exact Verbatim Match"| E["Confirmed<br/>+ Evidence Span"]
  D --> F["Editable Brief<br/>(To be confirmed)"]
  E --> F
  D --> G["Prioritised Questions<br/>& Reply Reconciliation"]
```

---

## Key Features Shipped

| Capability | What It Does |
| :--- | :--- |
| **Side-by-Side Original Viewer** | Keeps the client's exact wording immutable on the left with inline highlights on vague terms (`modern`, `quickly`, `ASAP`, `maybe`, `around`) and hover-linked evidence spans. |
| **Clause-Level + Domain Scoping** | Splits compound sentences safely (protecting `$1,500`, `Rs. 5,000`, `e.g.`) and adapts missing-decision rules by domain (`Web App`, `Mobile App`, `UI/UX Design`, `E-Commerce`, `General`). |
| **Two-Stage Quote Verifier** | Verifies every claimed quote verbatim against the source text (`verifyQuote`) and downgrades unverified AI claims or vague/hedged wording (`How Guardrail Works` + live hallucination simulator). |
| **3-Bucket Classifier** | Organizes requirements into **Confirmed**, **Unclear**, and **Missing** with verbatim quote badges, origin tags (`Original` / `From Reply`), and inline editing. |
| **Structured Editable Brief** | Builds an editable brief strictly from `Confirmed` details, locking unresolved fields as **`To be confirmed`**, with 1-click copy and **Print / Save PDF Sign-Off**. |
| **Client Reply Reconciliation** | Lets you type client answers to prioritised questions (`Critical` / `Important`) and reconcile them without mutating the original message—showing a live **Clarity Score Delta**. |
| **Deliverables Checklist & Drafts** | Tracks confirmed deliverables with custom item support, `localStorage` persistence, and Warm Paper / Dark Ink themes. |

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS v4, Framer Motion (`Bricolage Grotesque`, `Plus Jakarta Sans`, `JetBrains Mono`)
- **Backend:** Node.js, Express 4, Zod 3, `express-rate-limit`, optional Gemini / OpenAI structured JSON extraction + deterministic verified engine
- **Testing:** `node:test` + `tsx` (7 unit, LLM guardrail, and HTTP API integration tests)
- **Deployment:** Single-service Node/Render config (`render.yaml`) serving `frontend/dist` + `/api/brief/analyze`

---

## Local Setup & Verification

```bash
# 1. Install dependencies
npm install

# 2. Run backend + frontend dev servers
npm run dev
# Frontend: http://localhost:5173
# Backend:  http://localhost:3001 (GET /health, POST /api/brief/analyze)

# 3. Run all tests (7/7) and production build
npm test
npm run build
```

Optional environment variables (see [`.env.example`](./.env.example)):
- `GEMINI_API_KEY` or `OPENAI_API_KEY` — Enables Stage 1 LLM structured extraction (falls back automatically to the deterministic quote-verified engine when unset).
- `CORS_ORIGIN` — Comma-separated allowed origins (defaults to `http://localhost:5173`).
- `PORT` — Server port (defaults to `3001`).

---

## Team Limitless

- **Raj Kumar** — Frontend Lead & UI/UX Designer
- **Ankush Kumar** — Backend, AI & Deployment Lead
