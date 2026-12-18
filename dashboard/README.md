# Admin dashboard

The dashboard uses React, Vite, TypeScript, and Tailwind CSS. Authentication is handled by Supabase Auth through the backend API; administrator roles are verified by the API before the dashboard opens.

## Setup

From the repository root, run `npm install`. Copy `.env.example` to `.env` and set `VITE_API_URL` to the backend URL. Set `VITE_BUSINESS_TIME_ZONE` to the same IANA time zone used by the backend.

## Start

Run `npm run dev:dashboard` from the repository root. The dashboard runs at `http://localhost:5173`.

## Administrator access

Sign in with an existing administrator account. Staff accounts are rejected. Sessions are stored for the current browser tab and refreshed through the backend when needed. Never place the service-role key or another backend secret in dashboard configuration.

## Features

- Operations overview with today’s cleanings, overdue rooms, staff on duty, and recent scans.
- Room creation and editing, activation controls, QR renewal, and printable QR labels.
- Daily, weekly, and custom schedules with staff assignment.
- Proof trail filters by room, staff, and period; overdue view; signed photo previews; PDF and CSV exports; audit-chain verification.
