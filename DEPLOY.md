# Hosting Guide: GitHub Pages (Frontend) + Google Apps Script (Backend)

This project supports **free serverless deployment** using **GitHub Pages** for the React frontend and **Google Apps Script + Google Sheets** (`apps-script/Code.gs`) for the multi-user backend—with zero URL inputs or keys shown to end users.

---

## Step 1: Deploy the Google Apps Script Backend (3 minutes)
1. Open [Google Sheets](https://sheets.google.com) and create a new blank spreadsheet (e.g., `Ranjan Pathshala Study Hub DB`).
2. Click **Extensions -> Apps Script**.
3. Delete any starter code in `Code.gs`, then copy and paste the entire contents of `apps-script/Code.gs` from this repository and click **Save**.
4. *(Recommended)* In Apps Script **Project Settings**, check **Show "appsscript.json" manifest file in editor**, paste `apps-script/appsscript.json`, and click **Save** (sets `Asia/Kolkata` timezone and V8 runtime).
5. Click **Deploy -> New deployment -> Select type: Web app**:
   - **Description**: `Study Hub API v1`
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
6. Click **Deploy**, authorize permissions when prompted, and copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).
7. *(Auto-Created Sheets Tabs)* All 15 human-readable tabs (`Accounts`, `Daily Tasks`, `Master Routine`, `Mock CBT Logs`, `Skill Practice Logs`, `PYQ Checklist`, `30-Day GK`, `Exams`, `Goals`, `Reflections`, `Flashcards`, `Settings`, `Steno Attendance`, `Study Groups`, `Group Chat`) and 7 hidden backend tabs (`Users`, `Workspaces`, `Groups`, `GroupMessages`, `SharedRoutines`, `ResetCodes`, `RateLimits`) are **auto-created automatically** on the first Web App visit/request—no manual run needed. You can optionally run **`syncAllReadableSheets`** anytime to backfill older rows.
8. *(Optional Security Tip)* In Apps Script **Project Settings -> Script Properties**, the backend automatically creates a random private `SESSION_SECRET` on first run; you can rotate it anytime there without touching code.

> **Important**: Whenever you edit `Code.gs` later, deploy a **New version** (`Deploy -> Manage deployments -> Edit -> New version`) so the live URL updates.

---

## Step 2: Publish the Frontend on GitHub Pages
1. Push this repository to GitHub (`main` branch).
2. Open your GitHub repository -> **Settings -> Secrets and variables -> Actions -> Variables** tab -> click **New repository variable**:
   - **Name**: `VITE_APPS_SCRIPT_URL`
   - **Value**: paste your Google Apps Script Web App URL (`https://script.google.com/macros/s/.../exec`)
3. Open **Settings -> Pages**:
   - Under **Build and deployment -> Source**, select **GitHub Actions**.
4. Push to `main` (or open the **Actions** tab and click **Run workflow** on `Deploy Ranjan Pathshala Study Hub to GitHub Pages`).
5. The workflow builds with **Node 22**, outputs relative `./assets/` paths plus `.nojekyll`, and publishes your live site at `https://<your-username>.github.io/<your-repo>/` connected automatically to your Apps Script backend.

> **Troubleshooting GitHub Actions**:
> - Make sure **Settings -> Pages -> Source** is set to **GitHub Actions** (not "Deploy from a branch").
> - Make sure `VITE_APPS_SCRIPT_URL` is added under **Variables** (not Secrets) and ends with `/exec`.
> - If you previously pushed with an older `.gitignore`, confirm `src/data/pdfRoutines.ts` and `src/data/pyqCatalog.ts` are present in the repo.

---

## Optional: Self-Hosted Node.js Backend (with Live WebRTC Audio/Video Calls)
If you ever want live WebRTC audio/video study rooms in addition to chat/routines:
- Deploy `server.ts` on Render, Railway, Fly.io, or Cloud Run (Node 22+ recommended).
- Leave `VITE_APPS_SCRIPT_URL` empty and set `NODE_ENV=production`, `PORT=3000`, `SESSION_SECRET=<32+ random hex chars>`, and `DATA_DIR=/var/data/study-hub`.
- Build with `npm run build`, start with `npx tsx server.ts` (or `npm start` on Node 22.18+), and point health checks to `GET /api/health`.
