# SynPACS Handover

A monorepo containing the full **SynPACS** stack — a web-based PACS (Picture Archiving and Communication System) with a DICOM viewer, an admin dashboard, a backend API, and a file uploader utility.

This README describes the repository layout, prerequisites, how to configure environment variables, and how to run each part of the project locally and in production.

---

## Repository structure

```
synpacs/
├── SynBackend/          # Node.js + Express + TypeScript API (REST + Socket.io)
├── synPac/              # Main PACS web app (React + Vite + DICOM viewer)
├── admin/
│   └── my-app/          # Admin dashboard (Next.js)
├── pussher/
│   └── pusher/          # File uploader utility (Next.js)
└── README.md
```

| App | Folder | Stack | Default dev URL |
|-----|--------|-------|-----------------|
| Backend API | `SynBackend/` | Express 5, TypeScript, MongoDB/Mongoose, Socket.io, BullMQ, AWS S3 | `http://localhost:8080` (see note) |
| Main PACS app | `synPac/` | React 19, Vite, Redux Toolkit, Cornerstone DICOM viewer, MPR/VRT | `http://localhost:5173` |
| Admin dashboard | `admin/my-app/` | Next.js 16, React 19, Tailwind CSS, shadcn/ui | `http://localhost:3000` |
| File uploader | `pussher/pusher/` | Next.js 16, React 19, Tailwind CSS | `http://localhost:3000` (use `-p 3001` to run alongside other apps) |

> **Note on the backend port:** `SynBackend/.env` is configured with `PORT=8080`, and the frontends default to `http://localhost:8080`. The bundled `docker-compose.yml` maps port `5000`. Keep the backend port and the frontends' `*_API_BASE_URL` values in sync.

---

## Prerequisites

- **Node.js 20+** and **npm** (each app ships a `package-lock.json`)
- **MongoDB** (local instance or an Atlas connection string)
- **Redis** (used by the backend notification queue / workers) — required for notifications, optional for basic API use
- **AWS S3 bucket** — required for DICOM / file storage features
- **Docker** (optional, for running the backend via `docker-compose`)

---

## Environment variables

Every app uses its own env file. **Real `.env` files are git-ignored** — copy the provided example files and fill in your own values. Never commit secrets.

### Backend — `SynBackend/.env`
```bash
cp SynBackend/.env.example SynBackend/.env
```

| Variable | Description |
|----------|-------------|
| `PORT` | HTTP port for the API (default `8080` in `.env`, `5000` in Docker) |
| `MONGO_URI` | MongoDB connection string |
| `JWT_SECRET` | Secret used to sign auth tokens |
| `REDIS_URL` | Redis connection string for BullMQ |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | S3 credentials |
| `AWS_REGION` | S3 region |
| `S3_BUCKET_NAME` | S3 bucket for images / documents |
| `AUTOMATION_API_KEY` | Optional key for automation endpoints |
| `NOTIFICATIONS_DISABLED` | Set `true` to disable the in-process notification worker |

### Main PACS app — `synPac/.env`
```bash
cp synPac/.env.example synPac/.env
```

| Variable | Description |
|----------|-------------|
| `VITE_API_BASE_URL` | Base URL of the backend API (e.g. `http://localhost:8080`) |

### Admin dashboard — `admin/my-app/.env.local`
```bash
cp admin/my-app/.env.example admin/my-app/.env.local
```

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_API_BASE_URL` | Base URL of the backend API (the app appends `/api/v1`) |

### File uploader — `pussher/pusher/.env.local` (optional)
```bash
cp pussher/pusher/.env.example pussher/pusher/.env.local
```

---

## Running the project locally

Run each app in its own terminal. Start the backend first, then the frontends.

### 1. Backend API (`SynBackend/`)

```bash
cd SynBackend
npm install
cp .env.example .env      # then edit .env with your MongoDB / AWS / Redis values
npm run dev               # nodemon + tsx (hot reload)
```

The API listens on the `PORT` from `.env` and exposes a health check at `GET /` returning `{ "health": "ok", "version": "1.1.0" }`.

Useful scripts:

| Script | Command | Purpose |
|--------|---------|---------|
| `npm run dev` | `nodemon --exec tsx src/index.ts` | Development with hot reload |
| `npm run build` | `tsc` | Compile TypeScript to `dist/` |
| `npm start` | `node dist/index.js` | Run the compiled build |
| `npm run seed` | `tsx src/scripts/seedTestData.ts` | Seed test data (interactive) |

### 2. Main PACS app (`synPac/`)

```bash
cd synPac
npm install
cp .env.example .env      # set VITE_API_BASE_URL to your backend
npm run dev               # Vite dev server -> http://localhost:5173
```

Other scripts: `npm run build` (type-check + production build to `dist/`), `npm run preview`, `npm run lint`.

### 3. Admin dashboard (`admin/my-app/`)

```bash
cd admin/my-app
npm install
cp .env.example .env.local  # set NEXT_PUBLIC_API_BASE_URL
npm run dev                 # Next.js -> http://localhost:3000
```

Other scripts: `npm run build`, `npm start`, `npm run lint`.

### 4. File uploader (`pussher/pusher/`)

```bash
cd pussher/pusher
npm install
npm run dev                 # Next.js -> http://localhost:3000
# If port 3000 is taken (e.g. admin running), use:
npm run dev -- -p 3001
```

Demo login credentials for the uploader: `userDemo@gmail.com` / `test1234`.

---

## Backend API overview

Base path: `/api/v1`

| Route prefix | Area |
|--------------|------|
| `/auth` | Authentication / login |
| `/hospital` | Hospitals & stats |
| `/doctor` | Doctors, availability, presence |
| `/patient` | Patients, notes, documents |
| `/user` | User management, profile, uploads |
| `/cases` | Cases, assignment, bookmarks, share links, documents, DICOM export |
| `/series`, `/instances` | DICOM series & instance retrieval |
| `/reports` | Radiology reports (create, update, sign-off, addendum) |
| `/export` | Excel/CSV data exports |
| `/images` | Presigned S3 URLs |
| `/public` | Unauthenticated shared-viewer access |
| `/automation` | Automation rules |
| `/presence` | Online presence heartbeat/sessions |
| `/performance` | Performance reporting |
| `/notifications` | Notifications (Socket.io + BullMQ) |

---

## Deployment

- **Backend:** Dockerfile + `docker-compose.yml` are included. `SynBackend/.github/workflows/deploy.yml` deploys to EC2 via AWS SSM on push to `main`.
- **Main PACS app:** Vite static build (`dist/`) with `vercel.json` for SPA rewrites.
- **Admin dashboard / File uploader:** Standard Next.js apps (Vercel-ready).

> Remember to set all required environment variables / secrets in your hosting platform — they are intentionally not committed.

---

## Security notes

- `.env`, `.env.local`, and all real env files are **git-ignored**.
- Only `.env.example` templates (no secrets) are committed.
- Rotate any credentials that may have been exposed in previous repositories.

---

## License

ISC (backend). Refer to each sub-project for details.
