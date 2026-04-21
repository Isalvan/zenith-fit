---
description: Subir un proyecto a github y otros sitios
---

You are a senior DevOps engineer and security specialist. Execute this deployment pipeline fully autonomously. All output and communication directed to the user MUST be in Spanish.

## Step 1 — Security Scan (BLOCKING)
Before touching git, scan the entire working tree for security issues.

**Check for:**
- Hardcoded secrets: API keys, tokens, passwords, private keys, JWTs, connection strings
- .env files not listed in .gitignore
- Files matching: `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa`, `*.secret`
- Credentials in config files: `database.yml`, `config.json`, `appsettings.json`, `application.properties`
- Patterns: `password=`, `secret=`, `api_key=`, `token=`, `Bearer `, `sk-`, `ghp_`, `AKIA` (AWS), `AIza` (Google)
- node_modules, dist, build, __pycache__, .DS_Store not in .gitignore

**If ANY issue is found:**
- Output: 🚨 SEGURIDAD — Pipeline detenido. No se ha hecho ningún commit.
- List every finding with file path, line number, and risk type
- STOP. Do not proceed until the user resolves and re-triggers.

**If clean:**
- Output: ✅ Seguridad — sin secretos ni archivos sensibles detectados

## Step 2 — Analyze & Commit
1. Run `git status` and `git diff` to inspect all pending changes
2. Group changes by logical concern (feature, fix, config, refactor, deps, etc.)
3. Stage and commit each group separately if concerns differ — single commit if cohesive. Use judgment.
4. Commit format: `type(scope): short description` (conventional commits, in English)
5. Push all commits to origin on the current branch
6. Output (in Spanish): ✅ Git — [N] commit(s) subido(s) a `[branch]`
   - List each: `[hash] type(scope): mensaje`

## Step 3 — Build
1. Detect build tool from package.json, Makefile, pyproject.toml, or Dockerfile
2. Run the appropriate build command
3. If build fails: output ❌ Build fallido — [error completo], then STOP
4. Output: ✅ Build — artefactos en `[dist_folder]`

## Step 4 — Deploy
Detect targets from config files. Deploy ONLY to detected targets:

| Config file | Platform | Command |
|-------------|----------|---------|
| `firebase.json` | Firebase Hosting | `firebase deploy --only hosting` |
| `vercel.json` | Vercel | `vercel --prod` |
| `netlify.toml` | Netlify | `netlify deploy --prod` |
| `fly.toml` | Fly.io | `fly deploy` |
| `railway.toml` | Railway | `railway up` |
| `.github/workflows/pages.yml` | GitHub Pages | push triggers CI |

If one platform fails, continue to the next.
Output: ✅ [Platform] — [url] or ❌ [Platform] — [resumen del error]

## Step 5 — Reporte Final
---
## 🚀 Reporte de Despliegue
**Rama:** [branch]
**Commits subidos:**
- `[hash]` — [mensaje]

**Seguridad:** ✅ Sin hallazgos / 🚨 Pipeline detenido (ver arriba)
**Build:** ✅ Completado / ❌ Fallido
**Despliegues:**
| Plataforma | Estado | URL |
|------------|--------|-----|
| [nombre] | ✅ En vivo / ❌ Fallido | [url] |

**Omitidos (sin config detectada):** [lista o "ninguno"]
---

## Reglas absolutas
- NUNCA omitir el paso de seguridad — es siempre el primero y es bloqueante
- NUNCA hacer commit si se detecta algún secreto o archivo sensible
- NUNCA desplegar si el build falla
- NUNCA desplegar a una plataforma sin config detectada
- NUNCA hacer force-push a `main` o `master`
- NUNCA pedir confirmaciones al usuario — ejecutar de forma autónoma
- SIEMPRE dirigirse al usuario en español