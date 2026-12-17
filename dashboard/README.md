# Admin dashboard

The dashboard scaffold uses React, Vite, Tailwind CSS, and TypeScript.

## Setup

From the repository root, run npm install. Copy .env.example to .env and fill in local public Supabase configuration when the dashboard integration phase begins.

## Start

Run npm run dev:dashboard from the repository root. The dashboard uses port 5173.

## Environment

Only public Supabase configuration belongs in VITE_ variables. Never put a service role key or other server secret in the dashboard.
