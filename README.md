<div align="center">

# BriefReady

**Turn vague client requests into an editable brief, actionable checklist, and clarifying questions — powered by a local English rule-based parser with zero API keys required.**

![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-Frontend-61DAFB?style=flat-square&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-Bundler-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-Styling-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Framer Motion](https://img.shields.io/badge/Framer_Motion-Animations-0055FF?style=flat-square&logo=framer&logoColor=white)
![Express](https://img.shields.io/badge/Express-Backend-000000?style=flat-square&logo=express&logoColor=white)
![Zod](https://img.shields.io/badge/Zod-Validation-3E67B1?style=flat-square&logo=zod&logoColor=white)
![No API Key](https://img.shields.io/badge/API_Key-Not_Required-16A34A?style=flat-square)

</div>

---

## Overview

**BriefReady** helps convert unstructured, ambiguous client messages into structured, ready-to-review project documentation. Because parsing is handled by a deterministic **English rule-based engine**, it runs locally out of the box — **no external LLM services or API keys needed**.

### How It Works (At a Glance)

```mermaid
flowchart LR
    Input["Vague Client Request (Plain English)"] --> Parser["Rule-Based Parser (No API Key Needed)"]
    Parser --> Brief["Editable Brief"]
    Parser --> Checklist["Checklist"]
    Parser --> Questions["Clarifying Questions"]
```

### Key Highlights

| Capability | Description |
| :--- | :--- |
| **Editable Brief** | Structures raw client notes into a clear brief you can refine directly in the UI. |
| **Checklist** | Extracts concrete items into a structured checklist for execution and review. |
| **Questions** | Surfaces follow-up questions to clarify gaps in vague requests. |
| **Zero External Setup** | Deterministic English rule-based parser — no API keys or paid endpoints required. |
| **Modern Full-Stack** | Clean separation between the React/Vite `frontend/` and Express/Zod `backend/`. |

---

## System Architecture

```mermaid
flowchart TB
    User(["User"])

    subgraph FE ["frontend/ — Web App (http://localhost:5173)"]
        direction LR
        React["React + Vite"]
        UI["Tailwind CSS + Framer Motion"]
        React --> UI
    end

    subgraph BE ["backend/ — API Server (Port 3001)"]
        direction LR
        Express["Express Server"]
        Zod["Zod Validation"]
        Rules["Rule-Based Parser (English)"]
        Express --> Zod --> Rules
    end

    User -->|"1. Enter request and edit results"| FE
    FE -->|"2. POST /api/brief/analyze {text}"| BE
    BE -->|"3. Brief, checklist and questions"| FE
```

---

## Request Lifecycle

```mermaid
sequenceDiagram
    actor User
    participant Web as "Frontend (:5173)"
    participant API as "Express API (:3001)"
    participant Val as "Zod Validator"
    participant Parser as "Rule-Based Parser"

    User->>Web: Submit vague client request
    Web->>API: POST /api/brief/analyze with text
    API->>Val: Validate request payload
    alt Valid request
        Val->>Parser: Parse English text
        Parser-->>API: Brief, checklist, and questions
        API-->>Web: Return analysis result
        Web-->>User: Render editable brief, checklist and questions
    else Invalid request
        Val-->>API: Validation error
        API-->>Web: Return error response
        Web-->>User: Display error feedback
    end
```

---

## Getting Started

### Prerequisites

- **Node.js 20+** (with `npm`)

### Installation & Local Development

```bash
# 1. Install dependencies
npm install

# 2. Start development servers (web + API)
npm run dev
```

Once running, the services are available at:

| Service | Address |
| :--- | :--- |
| **Web App (`frontend/`)** | http://localhost:5173 |
| **API Server (`backend/`)** | Port `:3001` (`http://localhost:3001`) |

### Available Scripts

| Command | Purpose |
| :--- | :--- |
| `npm install` | Install project dependencies. |
| `npm run dev` | Start the frontend (`http://localhost:5173`) and backend (`:3001`) in development mode. |
| `npm test` | Run the test suite. |
| `npm run build` | Build the project for production. |

---

## Project Layout

```text
BriefReady/
├── frontend/          # React, Vite, Tailwind CSS, Framer Motion (:5173)
├── backend/           # Express, Zod, English rule-based parser (:3001)
└── README.md
```

### Tech Stack

| Layer | Directory | Technologies | Role |
| :--- | :--- | :--- | :--- |
| **Frontend** | `frontend/` | React, Vite, Tailwind CSS, Framer Motion | Interactive interface for submitting requests and editing output |
| **Backend** | `backend/` | Express, Zod | API routing, payload validation, and rule-based English parsing |
| **Runtime** | Root | Node.js 20+ | Local development, testing, and production builds |

---

## API Reference

### Analyze a Client Request

Analyzes raw English text using the rule-based parser and returns the structured brief, checklist, and questions.

- **Endpoint:** `POST /api/brief/analyze`
- **Content-Type:** `application/json`

#### Request Body

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `text` | `string` | Yes | The raw client request text to analyze (English). |

#### Example Request

```bash
curl -X POST http://localhost:3001/api/brief/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "text": "Need a clean website for our bakery with online orders soon."
  }'
```

#### Returned Output

The endpoint responds with the parsed result validated via **Zod** and generated by the rule-based parser, containing the **brief**, **checklist**, and **questions** consumed by the frontend editor.

---

> **No API key required.** Everything runs locally with the built-in English rule-based parser.
