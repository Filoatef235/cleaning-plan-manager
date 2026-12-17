# Backend

The API scaffold uses Fastify and TypeScript.

## Database

Apply the ordered SQL files under `supabase/migrations` to a Supabase project. Review `supabase/README.md` for schedule semantics, the role hook setup, and test database instructions. Use the separate test project for migration and integration checks.

## Setup

From the repository root, run npm install. Copy .env.example to .env and fill in local Supabase configuration when the backend integration phase begins.

## Start

Run npm run dev:backend from the repository root. The server listens on port 3000 and binds to the computer's network interfaces so a phone on the same LAN can reach it.

## Secrets

Keep the Supabase service role key and database connection string in the backend environment only. Do not commit .env.
