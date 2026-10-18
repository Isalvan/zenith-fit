# GEMINI.md - ZenithFit Project Context

> **ZenithFit** is a high-performance fitness tracking application built with React 19 and Firebase. This document provides the foundational context for AI agents working in this workspace.

---

## 📋 Project Overview

ZenithFit allows users to log workouts, track personal bests (PBs), and visualize progress through advanced statistics. It emphasizes speed, offline accessibility, and a futuristic "Zenith" aesthetic.

- **Primary Stack:** React 19, Vite, Firebase (Firestore, Auth, Hosting).
- **Styling:** Tailwind CSS 4 (using CSS variables for theme), Framer Motion (animations), Lucide React (icons).
- **Data Visualization:** Recharts for progress and volume tracking.
- **Intelligence Layer:** Integrated with **Antigravity Kit** (20+ specialized agents and 36 skills).

---

## 🏗️ Core Architecture

### Frontend
- **Views:** Managed in `src/App.jsx` using conditional rendering (`hidden` attribute for visited tabs, lazy loading, and CSS enter transitions; no router).
  - `dashboard`: Main entry point with quick stats, targets, and penalty status.
  - `logger`: Interactive strength workout logging interface (`WorkoutLogger.jsx`).
  - `cardio`: Interactive cardio session logging interface (`CardioLogger.jsx`).
  - `routines`: Routine management and weekly planning (`RoutinesView.jsx`).
  - `history`: List of past workout sessions with session merging (`HistoryView.jsx`).
  - `stats`: Data visualization of volume, frequency, and max weight (`StatsView.jsx`).
  - `weight`: Body weight logging and historical progress (`WeightView.jsx`).
  - `achievements`: Badges, milestones, and streak protections (`AchievementsView.jsx`).
  - `profile`: User settings, goals, notifications, and account management (`ProfileView.jsx`).
  - `export`: Data portability and summary report options (`ExportView.jsx`).
  - `Landing`: Public landing page shown to unauthenticated users (`Landing.jsx`).
  - `McpAuthorize`: Dedicated OAuth authorization consent screen (`McpAuthorize.jsx`).
- **State Management:** Functional components with React Hooks (`useState`, `useAuth`, `useNotifications`) and a centralized real-time workouts subscription provider (`WorkoutsContext.jsx`).
- **Styling System:** Defined in `src/index.css` using Tailwind `@theme`. Key custom classes: `.glass-card`, `.zenith-input`, `.nav-link`, `.section-label`, `.quick-stat-card`, `.bottom-dock`, `.num`, `.app-glow`.

### Backend & Data
- **Firebase:** Centralized in `src/firebase.js`.
  - **Firestore:** Configured with `experimentalForceLongPolling` and `persistentLocalCache` for robust offline support.
  - **Auth:** Google Sign-In via `GoogleAuthProvider`, restricted to verified emails in `src/shared/allowedUsers.js`.
- **Data Models:** Defined in `src/db/models.js`.
  - `users`: Profile and settings.
  - `workouts`: Strength and cardio sessions. Effective timestamp is `date ?? createdAt`.
  - `personalBests`: Tracking maximum weight and volume per exercise.
  - `routines`: Saved workout templates with sets and dropsets.
  - `weekly_plans` & `weekly_templates`: Weekly schedule and multi-week templates.
  - `weight_logs`: Daily body weight records (`weight_logs/{uid}/entries/{YYYY-MM-DD}`).
  - `streak_protections`: Logged rest and streak exceptions (`streak_protections/{uid}/entries/{YYYY-MM-DD}`).
  - `mcp_tokens`: SHA-256 hashed API tokens for MCP clients.
  - `penalty_status`: Penalty summaries and daily audit history (`penalty_status/{uid}` and `days` subcollection) synced by the penalty worker.

---

## 🤖 AI Agent Infrastructure (Antigravity Kit)

This project contains a sophisticated `.agent/` directory that expands the capabilities of Gemini:

- **Specialist Agents:** 20 roles (e.g., `frontend-specialist`, `performance-optimizer`, `test-engineer`) located in `.agent/agents/`.
- **Domain Skills:** 36 modules (e.g., `react-best-practices`, `tailwind-patterns`, `vulnerability-scanner`) in `.agent/skills/`.
- **Validation Scripts:** 
  - `python .agent/scripts/checklist.py .` - Quick development audit.
  - `python .agent/scripts/verify_all.py .` - Comprehensive pre-deployment check.

---

## 🚀 Building and Running

| Command | Action |
| --- | --- |
| `npm run dev` | Starts the Vite development server |
| `npm run build` | Builds the production bundle |
| `npm run lint` | Runs ESLint for code quality |
| `npm run preview` | Previews the production build locally |
| `npm run test` | Runs unit tests with Vitest |
| `npm run test:mcp` | Runs MCP test suite |
| `npm run test:rules` | Runs Firestore security rules tests against local emulator |
| `npm run deploy:rules` | Deploys only Firestore security rules |
| `firebase deploy` | Deploys to Firebase Hosting (requires CLI) |

---

## 🛠️ Development Conventions

1. **Design Principle:** Follow the "Zenith" aesthetic — `#00EEFF` accents, dark backgrounds, and glassmorphism. Avoid purple colors (Purple Ban).
2. **Component Pattern:** Small, focused components in `src/components/`. Use `framer-motion` for transitions.
3. **Data Integrity:** Always check `src/db/models.js` before modifying Firestore queries.
4. **Validation:** Before committing, run `python .agent/scripts/checklist.py .` to ensure security and quality standards are met.
5. **Clean Code:** Adhere to `@[skills/clean-code]` rules (Concise, Tested, Performant).

---

## 📁 Key Files Reference

- `src/App.jsx`: Main routing and view management.
- `src/firebase.js`: Firebase initialization and offline config.
- `src/index.css`: Tailwind 4 theme and global styles.
- `src/db/models.js`: Source of truth for database schema.
- `src/context/WorkoutsContext.jsx`: Single source of truth for workouts subscription.
- `src/shared/allowedUsers.js`: Authorized email whitelist for application access.
- `zenith-flowt-worker/`: Daily penalty worker integrating ZenithFit with Flowt.
- `zenith-mcp/`: Local stdio MCP adapter; `src/mcp/` Cloudflare Worker MCP server.
- `.agent/ARCHITECTURE.md`: Detailed documentation for the AI Agent system.

---

## 🧠 Gemini Added Memories
- [Seguridad] Blindaje de Firestore: Se han implementado reglas de seguridad robustas basadas en el principio de mínimo privilegio. Se protege el acceso por UID (document ID) en perfiles y planes, y por el campo `userId` en entrenamientos y rutinas. Se prohíbe la suplantación de identidad en actualizaciones.
- [Maestro] LootRadar: Frontend (React/Tailwind/Recharts) + Backend (Functions/Gemini/ScraperAPI). IA aprende selectores CSS y los guarda en 'domain_rules' para minimizar costes. Cronjob diario programado a las 03:00 AM para actualizar precios e historial. Configurado con emuladores locales de Firebase.
