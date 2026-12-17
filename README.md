# Cleaning Plan Manager

Cleaning staff scan room QR codes in the mobile app. The backend records scans and audit events. Administrators manage rooms and review cleaning proof in the dashboard.

## Projects

- mobile: Expo React Native application
- backend: Fastify API
- dashboard: React, Vite, and Tailwind CSS

## Local setup

Install Node.js 22.13 or newer and npm. From the repository root, run npm install, then copy each subproject's .env.example to .env and fill in local values.

Start one development server at a time with npm run dev:mobile, npm run dev:backend, or npm run dev:dashboard.

## Environment files

Keep real credentials in local .env files. Never commit .env files or place a Supabase service role key in mobile or dashboard configuration.

## Technical decisions

- The device creates a UUID scan ID at scan time so a retry can be handled idempotently by the API.
- Offline scans stay in a persistent device queue until the server confirms synchronization.
- Audit events are linked by a SHA-256 hash chain, with serialized inserts to prevent competing writes from forking the chain.

## Videos

- Walkthrough video: pending
- Strength Showcase video: pending
