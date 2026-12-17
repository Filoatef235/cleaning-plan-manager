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

Do not point database tests at the development project. This computer has no IPv6 route, while the project's direct database hostname resolves only to IPv6. Use the test project's Session Pooler URI so the connection works over IPv4. Put that URI in `SUPABASE_TEST_DB_URL` in `backend/.env.test` using `backend/.env.test.example` as a template. Do not commit that file or share its value in chat.

The schema checks are in `supabase/tests/phase3_schema.sql`. They require the `pgtap` extension and must run against the test project after applying the migrations. The test project may be reset between runs because it contains test data only.

To obtain the connection URI, open the test project's database connection settings, choose the Session Pooler, and copy its URI connection string. Save it as `SUPABASE_TEST_DB_URL` in `backend/.env.test`, then apply the migrations to the test project with the Supabase CLI. Run `supabase/tests/phase3_schema.sql` in that test project's SQL editor and confirm all 11 checks pass before applying the migrations to the development project.
