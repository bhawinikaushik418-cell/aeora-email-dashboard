# AEORA – Email Management Dashboard

A complete, one-page web dashboard that allows a **non-technical administrator** to manage recipients (**Clients**, **Therapists**, and **Trainees**), upload Excel files, edit personalized email templates (`{{name}}`), safely test emails, send individual emails via Gmail SMTP, and review complete delivery logs — without writing code or opening VS Code.

---

## Architecture Overview (Why Frontend & Backend Are Separate)

```text
┌─────────────────────────────┐         HTTPS REST API         ┌────────────────────────────────┐
│   React + Tailwind Frontend │ ─────────────────────────────► │   Python FastAPI Backend       │
│   Hosted on: Vercel         │ ◄───────────────────────────── │   Hosted on: Render / Railway  │
│   (Static SPA, fast global) │        JSON responses          │   • Gmail SMTP (SSL port 465)  │
└─────────────────────────────┘                                │   • Excel / CSV parsing        │
                                                               │   • SQLite DB + Email Logs     │
                                                               │   • Secret env vars (.env)     │
                                                               └────────────────────────────────┘
```

**Why host the FastAPI backend separately from Vercel?**
- Vercel excels at hosting static **React** frontends, while Serverless Functions have short execution timeouts and ephemeral/read-only filesystems.
- Batch email sending with safe delays between messages (`EMAIL_DELAY_SECONDS`), persistent SQLite storage, and Gmail SMTP SSL connections work much more reliably on a persistent Python host such as **Render** (Blueprint included in `render.yaml`) or **Railway** (`backend/Procfile` included).
- **Security benefit:** Gmail credentials (`GMAIL_SENDER_EMAIL` and `GMAIL_APP_PASSWORD`) live **only** on the backend host and are **never** exposed to the browser or Vercel frontend code.

---

## Project Structure

```text
aeora-email-dashboard/
├── backend/
│   ├── main.py                 # FastAPI server & REST API endpoints
│   ├── config.py               # Environment config, Test Mode default, credential redaction
│   ├── database.py             # SQLite tables (recipients, template, email_logs, test_email_logs)
│   ├── email_service.py        # Gmail SMTP SSL sender, {{name}} rendering, background job tracker
│   ├── excel_service.py        # Excel/CSV parser, email validator, role normalizer, sample generator
│   ├── schemas.py              # Pydantic request/response validation models
│   ├── requirements.txt        # Python dependencies
│   ├── Procfile                # Start command for Railway / Render / Heroku
│   ├── .env.example            # Safe backend environment template
│   └── sample_recipients.xlsx  # Sample Excel file for testing uploads
├── frontend/
│   ├── package.json
│   ├── index.html
│   ├── vite.config.js          # Local dev proxy (/api -> http://127.0.0.1:8000)
│   ├── tailwind.config.js      # Aeora brand colors & typography
│   ├── postcss.config.js
│   ├── vercel.json             # SPA rewrite rule for Vercel
│   ├── .env.example            # VITE_API_BASE_URL placeholder
│   └── src/
│       ├── main.jsx
│       ├── index.css
│       ├── api.js              # Fetch client communicating with FastAPI backend
│       ├── App.jsx             # One-page dashboard orchestrator
│       └── components/
│           ├── Header.jsx           # Brand bar, SMTP status badge, Test/Live mode switch
│           ├── StatsCards.jsx       # Total, Sent, Pending, Failed KPI cards
│           ├── RecipientSection.jsx # Table, search, role/status filters, add/edit/delete, Excel upload
│           ├── TemplateSection.jsx  # Subject, body, {{name}} helper, live preview, save
│           ├── SendSection.jsx      # 4 send buttons, confirmation modal, live progress bar
│           ├── LogsSection.jsx      # Separate Production & Test logs, filters, CSV export
│           └── Toast.jsx            # Success/error/info notifications
├── render.yaml                 # One-click Render Blueprint for backend hosting
├── .env.example                # Root environment variable reference
├── .gitignore                  # Protects .env, DB files, and real Excel sheets
└── README.md
```

---

## 1. Run Locally (Development)

### Step A: Backend Setup (FastAPI)

```powershell
cd aeora-email-dashboard\backend
pip install -r requirements.txt
copy .env.example .env
```

Edit `backend/.env` with your Gmail details (never share or commit this file):

```env
GMAIL_SENDER_EMAIL=your_gmail@gmail.com
GMAIL_APP_PASSWORD=your_16_char_app_password
TEST_RECIPIENT_EMAIL=sisters_email@gmail.com
TEST_MODE=true
EMAIL_DELAY_SECONDS=2
MAX_EMAILS_PER_BATCH=100
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

Start the backend server:

```powershell
uvicorn main:app --reload --port 8000
```

- API health check: `http://localhost:8000/api/health`
- Interactive API docs: `http://localhost:8000/docs`

### Step B: Frontend Setup (React + Tailwind)

Open a **second terminal**:

```powershell
cd aeora-email-dashboard\frontend
npm install
npm run dev
```

Open **`http://localhost:5173`** in your browser.

---

## 2. How a Non-Technical Administrator Uses the Dashboard

1. **Overview Cards (Top)** — Instantly see **Total Recipients**, **Total Emails Sent**, **Pending Emails**, and **Failed Emails**.
2. **Manage Recipients**
   - Click **Add Recipient** to add one person manually.
   - Click **Upload Excel / CSV** (or drag and drop a file) with columns **Name**, **Email**, and **Role** (`Client`, `Therapist`, or `Trainee`). Click **Sample Excel** to download a ready-made example sheet.
   - Duplicates and invalid emails are detected automatically and shown in an import summary.
   - Use the **Search box**, **Role buttons**, and **Status dropdown** to filter.
   - Use the pencil/trash icons to **Edit** or **Delete** recipients.
3. **Edit Email Template**
   - Update the **Subject** and **Body**.
   - Click **Insert `{{name}}`** so each person receives a personalized greeting (e.g., `Hello Aarav Sharma,`).
   - Check the **Live Email Preview** on the right (pick any recipient from the dropdown).
   - Click **Save Template**.
4. **Test Safely First (Default: TEST MODE ON)**
   - Click **Send to Clients**, **Send to Therapists**, **Send to Trainees**, or **Send to Everyone**.
   - Review the confirmation popup (category, recipient count, `[TEST]` subject).
   - In Test Mode, emails go **only** to your configured test inbox—never to real recipients—and are logged under **Test Logs**.
5. **Send Real Emails (Live Mode)**
   - After confirming your test emails look right, click the **TEST MODE: ON** pill in the top header and confirm switching to **Live Mode**.
   - Click one of the four **Send** buttons.
   - In the confirmation dialog, check the authorization box and type **`SEND`** in all capital letters.
   - Watch the live progress bar as emails go out individually (no CC/BCC, with a safe delay between messages). Anyone already marked `Sent` is skipped automatically so duplicates are never sent.
6. **Review Email Logs**
   - Toggle between **Production Logs** and **Test Logs** anytime.
   - Search, filter by status, or click **Export CSV** to download a report.

---

## 3. Step-by-Step Deployment (Vercel Frontend + Render Backend)

### Part 1: Push Your Code to GitHub

1. Create a new **private** repository on GitHub (e.g., `aeora-email-dashboard`).
2. Verify `.gitignore` is intact — **never** commit `backend/.env`, `backend/data/`, or real `.xlsx` files.
3. Push the `aeora-email-dashboard` folder to GitHub:
   ```powershell
   cd aeora-email-dashboard
   git init
   git add .
   git commit -m "Initial commit: Aeora Email Management Dashboard"
   git branch -M main
   git remote add origin https://github.com/<your-username>/aeora-email-dashboard.git
   git push -u origin main
   ```

### Part 2: Deploy the FastAPI Backend on Render

1. Go to [render.com](https://render.com) and sign in with GitHub.
2. Click **New + → Web Service** (or **Blueprint** to auto-read `render.yaml`) and select your `aeora-email-dashboard` repo.
3. Configure:
   - **Root Directory:** `backend`
   - **Environment:** `Python 3`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
4. Under **Environment Variables**, add:
   - `GMAIL_SENDER_EMAIL` = your Gmail address
   - `GMAIL_APP_PASSWORD` = your 16-character Gmail App Password
   - `TEST_RECIPIENT_EMAIL` = your safe test inbox email
   - `TEST_MODE` = `true`
   - `EMAIL_DELAY_SECONDS` = `2`
   - `MAX_EMAILS_PER_BATCH` = `100`
   - `ALLOWED_ORIGINS` = `https://your-project-name.vercel.app` *(update this after Part 3)*
5. Click **Create Web Service** and copy your deployed backend URL (e.g., `https://aeora-email-api.onrender.com`).

> **Note on Persistent Storage:** On Render's free tier, the filesystem resets on redeploy/sleep. For permanent production history across redeploys, either attach a **Render Persistent Disk** mounted at `/opt/render/project/src/backend/data` or swap SQLite for a managed Postgres database.

### Part 3: Deploy the React Frontend on Vercel

1. Go to [vercel.com](https://vercel.com) and sign in with GitHub.
2. Click **Add New… → Project** and import your `aeora-email-dashboard` repo.
3. Configure:
   - **Framework Preset:** `Vite`
   - **Root Directory:** `frontend` *(important!)*
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Under **Environment Variables**, add:
   - `VITE_API_BASE_URL` = your Render backend URL (e.g., `https://aeora-email-api.onrender.com`, **no trailing slash**)
5. Click **Deploy**.
6. Copy your live Vercel URL (e.g., `https://aeora-email-dashboard.vercel.app`).
7. Go back to **Render → Environment Variables**, set `ALLOWED_ORIGINS` to your exact Vercel URL, and save/redeploy the backend.

Your dashboard is now live and ready for a non-technical administrator to open in any browser!

---

## 4. Security Safeguards Built In

- Gmail App Password lives **only** in backend environment variables — never in React code, browser storage, or API responses.
- Exception/error strings are sanitized to redact credentials before logging.
- Strictly individual `To:` messages — CC/BCC bulk sending is never used.
- `TEST_MODE=true` by default; Live Mode requires both a mode switch confirmation AND typing `SEND` with a checkbox.
- Duplicate protection blocks duplicate emails in Excel uploads, manual adds, edits, and Live Mode re-sends (`Sent` status skipped).
- No automatic retries after ambiguous SMTP send errors so an already-sent email is never accidentally duplicated.
- Configurable rate limiting (`EMAIL_DELAY_SECONDS` and `MAX_EMAILS_PER_BATCH`).
