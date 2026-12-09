# FitMarket

FitMarket is a small marketplace app for clients and trainers. It provides account signup/login, trainer availability, client session booking, and a basic social-post API.

## Stack

- Frontend: React 18 (Create React App)
- Backend: PHP 8.3 with PDO PostgreSQL
- Database: PostgreSQL 16
- Local orchestration: Docker Compose

## Quick start

Docker Compose is the supported development environment. From the repository root, run:

```bash
docker compose up --build
```

Open the app at <http://localhost:3000>. The API health endpoint is available at <http://localhost:5000/api/health>.

To use different host ports:

```bash
FRONTEND_PORT=3001 BACKEND_PORT=5001 DB_PORT=5433 docker compose up --build
```

The frontend calls the backend at `http://localhost:<BACKEND_PORT>`, so no additional frontend configuration is required for this Compose setup.

Stop the services with:

```bash
docker compose down
```

To also remove local database data:

```bash
docker compose down -v
```

## Local development without the backend container

Start Postgres with Docker:

```bash
docker compose up -d db
```

The backend requires PHP 8.3+ with the `pdo_pgsql` extension enabled. Start it from the repository root:

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/gym_social \
php -S 0.0.0.0:5000 -t backend/public
```

In another terminal, start the frontend:

```bash
cd frontend
npm ci
REACT_APP_API_BASE_URL=http://localhost:5000 npm start
```

## Cloudflare Workers frontend deployment

In the Worker's **Settings → Build**, use these settings:

| Setting | Value |
| --- | --- |
| Root directory | Repository root (leave blank) |
| Build command | `npm --prefix frontend ci && CI=false npm --prefix frontend run build` |
| Deploy command | `npx wrangler deploy` |

`CI=false` lets Create React App emit the production bundle when its CSS
minifier reports warnings from Radix Themes.

The Worker name in `wrangler.jsonc` must match the Worker connected to this
repository. Wrangler serves `frontend/build` and falls back to `index.html` for
React Router routes.

Set `REACT_APP_API_BASE_URL` as a Cloudflare build variable to the public HTTPS
base URL of your PHP backend, without the `/api` suffix. The backend and its
PostgreSQL database require separate hosting. If the backend restricts CORS
origins, include the deployed frontend origin in its allowlist.

## API

- `GET /api/health`
- `POST /api/auth/signup`
- `POST /api/auth/login`
- `GET`, `POST /api/posts`
- `GET`, `POST /api/trainer-sessions`
- `PUT /api/trainer-sessions/:id`
- `POST /api/trainer-sessions/:id/cancel`
- `GET`, `POST /api/client-sessions`

For a fresh database volume, schema initialization runs automatically from `backend/sql/init.sql`.

## Checks

```bash
php -l backend/public/index.php
php -l backend/src/postsClass.php
php -l backend/src/schedulingClass.php
php -l backend/src/signupClass.php

cd frontend && npm ci && npm run build
```

There are currently no automated application tests.
