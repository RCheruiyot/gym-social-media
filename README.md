# FitMarket

FitMarket is a small marketplace app for clients and trainers. It provides account signup/login, trainer availability, client session booking, and a basic social-post API.

## Try the demo

Choose **Try demo** on the landing or login page to explore as a client without creating an account. Book a session with Maya Chen, then choose **Switch to trainer** to manage her schedule or edit her profile. **Switch to client** takes you back to the client dashboard.

The demo uses sample data in the current browser tab and works without the backend. Changes survive a refresh when session storage is available. **Exit demo** clears the sample data and leaves real accounts and bookings untouched.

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

For local Docker, open <http://localhost:3600>. Docker maps port 3600 to React's port 3000 inside the container.

In GitHub Codespaces, open the **Ports** tab and choose **Open in Browser** for port **3600**. If the port is missing, select **Forward a Port** and enter `3600`. Keep the port private. To use `localhost:3600` in a desktop browser, check that the forwarded address in desktop VS Code uses local port 3600.

The frontend proxies `/api` to the PHP service over the Compose network. Only the frontend port needs forwarding. Open `/api/health` on the same address to check the connection.

To use different host ports:

```bash
FRONTEND_PORT=3001 BACKEND_PORT=5001 DB_PORT=5433 docker compose up --build
```

The API is also available directly at `http://localhost:<BACKEND_PORT>` for local testing. The default backend port is 5000.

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

The backend requires PHP 8.3+ with the `pdo_pgsql` and `mbstring` extensions enabled. Start it from the repository root:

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

## Room and equipment reservations

Each active training slot reserves its physical location and equipment for the full time range. Use consistent names across trainers and include the gym name to distinguish separate facilities. For example, enter `West Gym Studio A` for the room and `West Gym Rack 1, West Gym Bike 2` for equipment. Matching ignores capitalization and extra spaces. Leave the location blank or use `Video call` when no room is needed.

Back-to-back sessions can use the same resources. Cancelling a client booking reopens the trainer's slot and keeps its reservations. Changing the resources or cancelling the trainer's slot releases them.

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
docker compose exec backend php tests/schedulingConflicts.php
php -l backend/src/signupClass.php

cd frontend && npm ci && npm run build
```

Run the demo tests from the repository root with `CI=true npm --prefix frontend test -- --runInBand`.
