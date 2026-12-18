# Admin dashboard

The dashboard uses React, Vite, TypeScript, and Tailwind CSS. Authentication is handled by Supabase Auth through the backend API; administrator roles are verified by the API before the dashboard opens.

## Setup

From the repository root, run `npm install`. Copy `.env.example` to `.env` and set `VITE_API_URL` to the backend URL. Set `VITE_BUSINESS_TIME_ZONE` to the same IANA time zone used by the backend. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the same development project used by the backend; the anon key is public and must never be replaced with a service-role key.

## Start

Run `npm run dev:dashboard` from the repository root. The dashboard runs at `http://localhost:5173`.

## Administrator access

Sign in with an existing administrator account. Staff accounts are rejected. Sessions are stored for the current browser tab and refreshed through the backend when needed. Never place the service-role key or another backend secret in dashboard configuration.

## Features

- Operations overview with today’s cleanings, overdue rooms, staff on duty, and recent scans.
- Room creation and editing, activation controls, QR renewal, and printable QR labels.
- Daily, weekly, and custom schedules with staff assignment. The staff list refreshes automatically while the Rooms & Schedules page is open, and exact duplicate active schedules are rejected.
- Proof trail filters by room, staff, and period; overdue view; signed photo previews; PDF and CSV exports; audit-chain verification.
- Supabase Realtime scan feed on the overview and proof trail. The subscription uses the signed-in administrator token and database row-level security; the overview shows when the feed is connected.
- Light and dark appearance, switchable from the sign-in screen or dashboard header; the choice is saved in the current browser.

The `backend/supabase/migrations/202612180003_realtime_scan_feed.sql` migration adds `public.scans` to the Supabase Realtime publication. Apply it to the development project before using the live feed. When a staff member makes an online scan or a queued scan syncs, the overview metrics and recent scan list refresh automatically; the proof trail refreshes its current scan filter.

Room, schedule, and staff changes are saved by the backend. The mobile app refreshes its assigned-room list when the staff member returns to it and periodically while it is open, so dashboard edits propagate without manually refreshing the app.
