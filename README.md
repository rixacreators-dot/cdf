# RIXA — Fashion Design Learning & 3D Visualization Platform

RIXA is a digital fashion design studio and course completion platform developed for **CDF (Costume Design and Fashion)** department students.

## Technology Stack

- **Framework:** Next.js (App Router, JavaScript / JSX)
- **Styling:** Custom CSS and CSS Modules (`styles/globals.css`, `*.module.css`)
- **Animations:** Framer Motion
- **Icons:** Lucide React
- **Database & ORM:** PostgreSQL with Prisma ORM
- **Authentication:** Auth.js / NextAuth v5 with Argon2id password hashing and rate limiting
- **Object Storage:** Cloudflare R2 (S3-compatible private presigned upload/download URLs)
- **Deployment:** Vercel

## Local Setup

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Configure environment variables:**

   Copy `.env.example` to `.env` and set your PostgreSQL, Auth.js, and Cloudflare R2 values:

   ```bash
   cp .env.example .env
   ```

   Required variables:
   - `DATABASE_URL` — PostgreSQL connection string
   - `AUTH_SECRET` — Cryptographically random secret (`npx auth secret`)
   - `AUTH_URL` — Application base URL (e.g. `http://localhost:3000`)
   - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` — Cloudflare R2 server-side credentials

3. **Generate Prisma Client & apply database migrations:**

   ```bash
   npm run prisma:generate
   npm run prisma:migrate
   ```

4. **Start the development server:**

   ```bash
   npm run dev
   ```

## Production Build

```bash
npm run build
npm run start
```

## Architecture Overview

- `app/` — App Router pages and API endpoints (`/`, `/login`, `/student/*`, `/staff/dashboard`, `/admin/dashboard`, `/api/*`)
- `components/` — Modular UI, branding, layout, landing, dashboard, course, and code-split 3D boundary components
- `features/` — Domain services for authentication, courses, progress calculation, and private R2 storage
- `lib/` — Server singletons (`prisma.js`, `auth.js`, `auth.config.js`, `storage.js`)
- `prisma/` — Relational schema and SQL migrations (`schema.prisma`, `migrations/`)
