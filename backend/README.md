# Backend API

The backend is a Fastify API for Supabase Auth, PostgreSQL, and the private `scan-photos` storage bucket. Every JSON route validates its input with Zod. Responses use one error shape: `{ "statusCode": number, "error": string, "message": string }`.

## Setup

Install only the backend workspace dependencies from the repository root:

```powershell
npm install --prefix backend --workspaces=false
```

Copy `backend/.env.example` to `backend/.env` and set the development Supabase URL, anon key, service-role key, and PostgreSQL connection URI. Keep the service-role key and database URI inside `backend/` and do not commit `.env`.

Set `CORS_ORIGINS` to a comma-separated list of dashboard origins. The defaults allow the local dashboard at `http://localhost:5173`. `BUSINESS_TIME_ZONE` defaults to `Africa/Cairo` and accepts an IANA time zone. The API binds to `0.0.0.0` on port `3000` so a phone on the same LAN can reach it.

Configure Supabase Auth to use `public.custom_access_token_hook` as the Custom Access Token Hook. The API verifies each bearer token with Supabase Auth and reads the signed `app_metadata.role` claim. A valid role is `staff` or `admin`; user-editable metadata is not used for authorization.

When a Session Pooler URI uses `sslmode=require`, the PostgreSQL driver is configured to preserve libpq's standard `require` semantics while keeping TLS encryption enabled. This supports the Supabase-provided pooler URI on Node's newer PostgreSQL driver versions.

## Run

From the repository root:

```powershell
npm run dev --prefix backend --workspaces=false
```

The health endpoint is `GET http://localhost:3000/health`.

## Development seed

Set `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_STAFF_EMAIL`, and `SEED_STAFF_PASSWORD` in the local `backend/.env` file, then run `npm run seed --prefix backend --workspaces=false`. The script creates or reuses confirmed development accounts, adds or reuses ten `Training Room` records across floors 1 and 2, assigns daily schedules to the seed staff member, and records the previous week through `public.record_scan`. It intentionally omits one room cleaning from yesterday. Re-running it is safe: room and schedule rows are reused, scan IDs are stable, and existing scans are not duplicated. Passwords are not printed. Run only against the development database.

The evaluator demo account emails and passwords are listed in the root README. Keep backend database credentials, Supabase API keys, and local `.env` files out of source control.

## Routes

| Method and route | Access | Behavior |
|---|---|---|
| `POST /auth/register` | Public, rate limited | Creates a staff account and profile through the auth trigger. Email confirmation may be required before a session is available. |
| `POST /auth/login` | Public, rate limited | Returns the access token, refresh token, and expiry from Supabase Auth. |
| `POST /auth/refresh` | Public, rate limited | Rotates an expired access and refresh token pair. |
| `POST /auth/forgot-password` | Public, rate limited | Requests a reset email and always returns the same accepted response. |
| `GET /auth/me` | Signed in | Returns the current profile and role. |
| `GET /rooms/my` | Staff | Returns active assigned rooms scheduled for today with a computed `due`, `done`, or `overdue` status. |
| `GET /rooms` | Admin | Lists rooms including their QR tokens. |
| `GET /staff` | Admin | Lists staff profiles for schedule assignment. |
| `GET /schedules` | Admin | Lists room cleaning schedules for dashboard management. |
| `POST /rooms` | Admin | Creates a room with a 256-bit URL-safe QR token. |
| `PATCH /rooms/:id` | Admin | Updates room fields and can regenerate the QR token. |
| `POST /rooms/:roomId/schedules` | Admin | Adds a daily, weekly, or custom schedule and assigns a staff profile. |
| `PATCH /schedules/:id` | Admin | Updates or deactivates a schedule. |
| `POST /scans` | Signed in | Records a QR scan idempotently and writes its audit event in the same database transaction. |
| `POST /scans/sync` | Signed in | Accepts 1–100 queued scans and returns each result independently. |
| `POST /scans/:id/photo` | Scan owner or admin | Stores JPEG, PNG, or WebP evidence up to 5 MiB and returns a five-minute signed URL. |
| `GET /scans/my` | Staff | Returns the signed-in staff member’s paginated scan history. |
| `GET /scans` | Admin | Returns paginated scans with optional room, staff, and time filters. Photo paths are accompanied by short-lived signed URLs. |
| `GET /reports/overdue` | Admin | Lists missed cleanings for a business date in `BUSINESS_TIME_ZONE`. Past dates are evaluated after that date’s cleaning window. |
| `GET /reports/proof?format=csv\|pdf` | Admin | Exports room and period proof with staff, timestamps, checklist, photo reference, and audit hash. |
| `GET /audit/verify` | Admin | Recomputes the full append-only audit hash chain. |
| `POST /notifications/devices` | Signed in | Registers this phone's Expo push token for the signed-in account. |
| `DELETE /notifications/devices/:deviceId` | Signed in | Removes this phone's token on sign-out. |
| `POST /notifications/overdue/run` | Admin | Runs the overdue notification job immediately and returns queued/sent/failed counts. |

## Overdue push alerts

The backend checks once per minute in `BUSINESS_TIME_ZONE`. It sends one alert per active assigned schedule, device, and business date after the schedule window ends, if no scan for that assigned staff member and room exists for the date. A unique delivery row prevents duplicates; temporary failures retry with backoff (up to four attempts). Expo receipts are checked after 15 minutes, and a `DeviceNotRegistered` response deactivates the device token. Signing out removes its registration. The backend must stay running; for production, host it as an always-on service.

Apply the migration separately to development and the dedicated test database:

```cmd
npm run db:migrate:push --prefix backend --workspaces=false
npm run db:migrate:push --prefix backend --workspaces=false -- --test
```

Remote push requires an Android development build (Expo Go on Android does not support remote push for this Expo SDK), an EAS project ID, and Firebase Cloud Messaging V1 credentials configured for the EAS project. From `mobile/`, run `npx eas-cli@latest login` and `npx eas-cli@latest init`, then configure the Firebase FCM V1 service account with `npx eas-cli@latest credentials --platform android`. Build/install with `npx eas-cli@latest build --profile development --platform android`. Staff enable alerts from **Today’s rooms → Enable alerts**. The admin manual-run endpoint is useful for testing without waiting a minute; send it an admin bearer token.

Schedule windows, recurrence days, and report dates use `BUSINESS_TIME_ZONE`; device scan timestamps and audit hashes use UTC. Daily schedules repeat every day; weekly schedules require one weekday; custom schedules accept one or more weekdays (`0` is Sunday, `6` is Saturday). Overnight windows are not supported. A scan from staff who are not assigned to the room is rejected, including offline sync; the response names the room when it can be resolved from its QR token. Status is computed from the schedule window and scans; it is not stored.

The database `record_scan` function serializes writes with an advisory lock and owns the scan-plus-audit transaction. The API obtains that same lock before checking for an existing scan ID, so concurrent duplicate requests return one stored scan and a stable duplicate result.

## Schedule duplicate handling

Active schedules cannot duplicate the same room, staff member, recurrence days, and time window. The API returns `409` with `This schedule already exists` for an exact duplicate. Different days or time windows remain valid. A partial unique database index enforces this rule for writes outside the API as well.

## Tests

Unit and route tests use Vitest and `Fastify.inject`; they do not need a listening port or database:

```powershell
npm run test:unit --prefix backend --workspaces=false
npm run typecheck --prefix backend --workspaces=false
npm run typecheck:test --prefix backend --workspaces=false
```

Database integration checks use only the separate test project. Copy `backend/.env.test.example` to `backend/.env.test`, fill in the test project URL, test keys, and Session Pooler URI, then run:

```powershell
npm run test:integration --prefix backend --workspaces=false
```

The script runs the rollback-only `supabase/tests/phase3_schema.sql` checks, then exercises concurrent scan writes and repository queries against PostgreSQL. The concurrency check requires an empty audit log in the dedicated test project so it can verify the chain from its genesis hash; it deletes only the rows it creates before exit. It accepts `PSQL_PATH` when `psql` is not on `PATH`; on this computer it uses the installed PostgreSQL 17 executable by default. The tests require the `pgtap` extension. They never connect to the development project.

## Manual API check

Start the API, then check health:

```powershell
Invoke-RestMethod http://localhost:3000/health
```

Log in and keep the returned access token in a local PowerShell variable:

```powershell
$login = Invoke-RestMethod http://localhost:3000/auth/login -Method Post -ContentType 'application/json' -Body '{"email":"STAFF_EMAIL","password":"STAFF_PASSWORD"}'
$headers = @{ Authorization = "Bearer $($login.access_token)" }
Invoke-RestMethod http://localhost:3000/rooms/my -Headers $headers
```

Submit a scan using the room QR token returned to an admin:

```powershell
$scan = @{ scan_id = [guid]::NewGuid().ToString(); qr_token = 'ROOM_QR_TOKEN'; scanned_at = [DateTime]::UtcNow.ToString('o'); checklist = @() } | ConvertTo-Json
Invoke-RestMethod http://localhost:3000/scans -Method Post -Headers $headers -ContentType 'application/json' -Body $scan
```

Try an invalid body and a staff request to an admin route:

```powershell
Invoke-RestMethod http://localhost:3000/scans -Method Post -Headers $headers -ContentType 'application/json' -Body '{}'
Invoke-RestMethod http://localhost:3000/rooms -Headers $headers
```

Both failures return the shared error shape; the invalid body is `400`, and the staff request is `403`.
