# Supabase database

Apply the migration files in timestamp order. They create the application tables, profile trigger, role claim hook, row-level security policies, private photo bucket, scan recording function, and audit hash chain.

## Database choices

- `days_of_week` uses integers from `0` (Sunday) through `6` (Saturday).
- `daily` schedules repeat every day and leave `days_of_week` empty.
- `weekly` schedules repeat on exactly one selected day.
- `custom` schedules repeat on one or more selected days.
- Time windows must end later on the same day; overnight windows are not supported.
- A scan is rejected unless the staff member has an active schedule for that room. The database accepts past device timestamps for offline sync and rejects timestamps more than five minutes in the future.
- `record_scan` is restricted to the backend service role. It serializes scan writes, returns an existing scan for a repeated ID from the same staff member, and inserts its audit event in the same transaction.
- Audit hashes use UTF-8 text in this order, with a pipe between fields: previous hash, scan UUID, actor UUID, action, UTC timestamp formatted as `YYYY-MM-DDTHH:MM:SS.ffffffZ`. The first previous hash is 64 zeroes.
- The `scan-photos` bucket is private, accepts JPEG, PNG, or WebP files up to 5 MiB, and has no direct client access policies.

## Auth role claim

Configure Supabase Auth to use `public.custom_access_token_hook` as the Custom Access Token Hook. The hook copies the role from `profiles` into the signed token's `app_metadata.role` claim. Admin status comes from this server-controlled claim, not user-editable metadata.

## Test database

Do not point database tests at the development project. This computer has no IPv6 route, while the project's direct database hostname resolves only to IPv6. Use the test project's Session Pooler URI so the connection works over IPv4. The test project is in `eu-west-1`; its Session Pooler host is `aws-1-eu-west-1.pooler.supabase.com`. Put the URI in `SUPABASE_TEST_DB_URL` in `backend/.env.test` using `backend/.env.test.example` as a template. Do not commit that file or share its value in chat.

The database checks are in `supabase/tests/phase3_schema.sql`. They require the `pgtap` extension and run inside a transaction that rolls back its test users, room, scan, and audit event. They cover RLS, role claims, QR token access, idempotent scan recording, assignment enforcement, future timestamps, append-only audit behavior, and tamper detection. All 29 checks passed against the test project.

The test project is in `eu-west-1`; its Session Pooler host is `aws-1-eu-west-1.pooler.supabase.com`. The checked-in example includes its host and username but no password. Keep the full test URI in the ignored `backend/.env.test` file, and percent-encode special characters in the password portion of the URI. The development URI template is in `backend/.env.example`.

To run the database checks from the repository root in PowerShell:

```powershell
$entry = Get-Content backend/.env.test | Select-Object -First 1
$dbUrl = $entry.Substring('SUPABASE_TEST_DB_URL='.Length)
& 'C:\Program Files\PostgreSQL\17\bin\psql.exe' $dbUrl -X -v ON_ERROR_STOP=1 -f backend/supabase/tests/phase3_schema.sql
```
