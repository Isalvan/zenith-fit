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
- **Views:** Managed in `src/App.jsx` using conditional rendering and `AnimatePresence`.
  - `dashboard`: Main entry point with quick stats.
  - `logger`: Interactive workout logging interface.
  - `history`: List of past workout sessions.
  - `stats`: Data visualization of volume and max weight.
  - `export`: Data portability options.
- **State Management:** Functional components with React Hooks (`useState`, `useAuth`, `useDashboardMetrics`).
- **Styling System:** Defined in `src/index.css` using Tailwind `@theme`. Key custom classes: `.glass-card`, `.zenith-input`, `.nav-link`.

### Backend & Data
- **Firebase:** Centralized in `src/firebase.js`.
  - **Firestore:** Configured with `experimentalForceLongPolling` and `persistentLocalCache` for robust offline support.
  - **Auth:** Google Sign-In via `GoogleAuthProvider`.
- **Data Models:** Defined in `src/db/models.js`.
  - `users`: Profile and settings.
  - `workouts`: Nested sessions with exercises and sets.
  - `personalBests`: Tracking maximum weight and volume per exercise.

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
- `.agent/ARCHITECTURE.md`: Detailed documentation for the AI Agent system.

---

## 🧠 Gemini Added Memories
- [Seguridad] Blindaje de Firestore: Se han implementado reglas de seguridad robustas basadas en el principio de mínimo privilegio. Se protege el acceso por UID (document ID) en perfiles y planes, y por el campo `userId` en entrenamientos y rutinas. Se prohíbe la suplantación de identidad en actualizaciones.
- [Maestro] LootRadar: Frontend (React/Tailwind/Recharts) + Backend (Functions/Gemini/ScraperAPI). IA aprende selectores CSS y los guarda en 'domain_rules' para minimizar costes. Cronjob diario programado a las 03:00 AM para actualizar precios e historial. Configurado con emuladores locales de Firebase.
