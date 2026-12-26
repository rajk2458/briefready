# BriefReady
Turns a vague client request into an editable brief, checklist and questions. Rule-based parser (English), no API key needed.

## Run (Node 20+)
    npm install
    npm run dev     # web http://localhost:5173, API :3001
    npm test
    npm run build

## Layout
`frontend/` React, Vite, Tailwind, Framer Motion. `backend/` Express, Zod. API: `POST /api/brief/analyze {text}`.
