# Cleaning Plan Manager

Cleaning Plan Manager helps staff record room cleanings and lets administrators manage rooms, schedules, and cleaning evidence.

## Projects

- `mobile`: Expo React Native app for staff sign-in, assigned rooms, QR scans, scan history, and offline scan sync.
- `backend`: Fastify API backed by Supabase Auth, PostgreSQL, and private photo storage.
- `dashboard`: React and Vite admin site for staff assignments, rooms, schedules, reports, and scan evidence.

Staff can scan only rooms assigned to them. Scan IDs make retries idempotent, and scans created offline stay queued on the device until they can sync. Administrators can manage room QR codes and schedules, review scan records, export proof, and verify the audit chain. Exact duplicate active schedules are rejected.

## Bonus tasks implemented

- Supabase Realtime scan feed on the dashboard.
- Overdue push notifications for registered staff devices.
- Light and dark themes in the mobile app and dashboard.

## Setup

Install Node.js 22.13 or newer and npm. From the repository root, run:

```cmd
npm install
```

Copy each project's `.env.example` to its local `.env` and fill in the required values. Keep real credentials out of source control. The Supabase service-role key belongs only in the backend environment.

Run the backend and the client you want to use in separate terminals from the repository root:

```cmd
npm run dev:backend
```

```cmd
npm run dev:mobile
```

```cmd
npm run dev:dashboard
```

The backend health check is `http://localhost:3000/health`. The dashboard runs at `http://localhost:5173`. For a physical phone, set `EXPO_PUBLIC_API_URL` in `mobile/.env` to the computer's current LAN address and port 3000; the phone and computer need network connectivity to each other.

## Development seed

See [backend/README.md](backend/README.md#development-seed) for development seed setup. Seed only the development project, never a production database.

## Demo accounts

Use these seeded accounts to explore the demo:

| Role | Email | Password |
|---|---|---|
| Staff | `seed-staff@example.com` | `RoomTest26!` |
| Admin | `seed-admin@example.com` | `A41BDE20A0186ED3A5083B398B65B7C6178E49A81C3C5459` |

## Technical decisions

- The mobile device creates a UUID scan ID when a scan is made. The backend returns the existing scan for a retry with the same ID instead of recording another scan.
- Offline scans are stored in a persistent local queue scoped to the signed-in user and remain there until the server confirms synchronization.
- The API checks that the signed-in staff member is assigned to a scanned room and includes the room name in the rejection message.
- Active schedules with the same room, staff member, recurrence days, and time window are blocked.
- Supabase Realtime scan events refresh the dashboard overview and proof trail without manual refresh.
- Light and dark themes are available in the dashboard and mobile app, with each app saving its own preference.
- Audit events are linked by a SHA-256 hash chain, with serialized inserts to prevent competing writes from forking the chain.

## Videos

- Walkthrough video (4–5 minutes): [Add video link]
- Strength Showcase video (2–3 minutes): [Add video link]
