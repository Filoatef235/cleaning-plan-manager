create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;
begin;

insert into auth.users (
  id, aud, role, email, encrypted_password, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at
)
values
  (
    '00000000-0000-0000-0000-000000000010',
    'authenticated',
    'authenticated',
    'phase3-staff@cleaning.test',
    'test-password-hash',
    '{}'::jsonb,
    '{"name":"Phase 3 Staff"}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000011',
    'authenticated',
    'authenticated',
    'phase3-unassigned@cleaning.test',
    'test-password-hash',
    '{}'::jsonb,
    '{"name":"Phase 3 Unassigned"}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000012',
    'authenticated',
    'authenticated',
    'phase3-admin@cleaning.test',
    'test-password-hash',
    '{}'::jsonb,
    '{"name":"Phase 3 Admin"}'::jsonb,
    now(),
    now()
  );

update public.profiles
set role = 'admin'
where id = '00000000-0000-0000-0000-000000000012';

insert into public.rooms (id, name, floor, qr_token)
values (
  '00000000-0000-0000-0000-000000000020',
  'Phase 3 Test Room',
  1,
  'phase3-test-qr-token'
);

insert into public.cleaning_schedules (
  id, room_id, assigned_to, frequency, window_start, window_end
)
values (
  '00000000-0000-0000-0000-000000000030',
  '00000000-0000-0000-0000-000000000020',
  '00000000-0000-0000-0000-000000000010',
  'daily',
  '08:00',
  '17:00'
);

select public.record_scan(
  '00000000-0000-0000-0000-000000000040',
  'phase3-test-qr-token',
  '00000000-0000-0000-0000-000000000010',
  now(),
  '[]'::jsonb
);

select public.record_scan(
  '00000000-0000-0000-0000-000000000040',
  'phase3-test-qr-token',
  '00000000-0000-0000-0000-000000000010',
  now(),
  '[]'::jsonb
);

set local request.jwt.claim.role = 'service_role';

select plan(29);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.profiles'::regclass),
  'profiles has row level security enabled'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.rooms'::regclass),
  'rooms has row level security enabled'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.cleaning_schedules'::regclass),
  'cleaning_schedules has row level security enabled'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.scans'::regclass),
  'scans has row level security enabled'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.audit_log'::regclass),
  'audit_log has row level security enabled'
);

select ok(
  (select buckets.public is false from storage.buckets as buckets where buckets.id = 'scan-photos'),
  'scan photo bucket is private'
);

select ok(
  exists (
    select 1
    from pg_trigger
    where tgrelid = 'public.audit_log'::regclass
      and tgname = 'audit_log_prevent_update_delete'
      and not tgisinternal
  ),
  'audit_log rejects row updates and deletes'
);

select ok(
  exists (
    select 1
    from pg_trigger
    where tgrelid = 'public.audit_log'::regclass
      and tgname = 'audit_log_prevent_truncate'
      and not tgisinternal
  ),
  'audit_log rejects truncation'
);

select ok(
  not has_function_privilege(
    'authenticated',
    'public.record_scan(uuid,text,uuid,timestamp with time zone,jsonb)',
    'EXECUTE'
  ),
  'authenticated clients cannot call record_scan directly'
);

select ok(
  not has_column_privilege('authenticated', 'public.rooms', 'qr_token', 'SELECT'),
  'authenticated clients cannot read room QR tokens directly'
);

select is(
  public.audit_entry_hash(
    '0000000000000000000000000000000000000000000000000000000000000000',
    '00000000-0000-0000-0000-000000000001'::uuid,
    '00000000-0000-0000-0000-000000000002'::uuid,
    'scan_recorded',
    '2026-12-17 12:00:00+00'::timestamptz
  ),
  'acb167ba39c83812c13e5858e9346048dfaa42e470ff95a9ad9dd603f468df02',
  'audit hash uses the documented stable serialization'
);

select is(
  public.custom_access_token_hook(
    jsonb_build_object(
      'user_id', '00000000-0000-0000-0000-000000000012',
      'claims', jsonb_build_object('app_metadata', '{}'::jsonb)
    )
  ) #>> '{claims,app_metadata,role}',
  'admin',
  'access token hook adds the profile role to app metadata'
);

select is(
  (select role from public.profiles where id = '00000000-0000-0000-0000-000000000010'),
  'staff',
  'auth user trigger assigns the staff role'
);

select is(
  (select count(*) from public.scans where id = '00000000-0000-0000-0000-000000000040'),
  1::bigint,
  'repeated scan ID creates one scan'
);

select is(
  (select count(*) from public.audit_log where scan_id = '00000000-0000-0000-0000-000000000040'),
  1::bigint,
  'repeated scan ID creates one audit event'
);

select is(
  public.verify_audit_chain() ->> 'valid',
  'true',
  'audit chain verifies after scan recording'
);

select throws_ok(
  $$select public.record_scan(
    '00000000-0000-0000-0000-000000000041',
    'unknown-token',
    '00000000-0000-0000-0000-000000000010',
    now(),
    null
  )$$,
  'P0001',
  'unknown_or_inactive_qr_token',
  'unknown QR token is rejected'
);

update public.rooms
set is_active = false
where id = '00000000-0000-0000-0000-000000000020';

select throws_ok(
  $$select public.record_scan(
    '00000000-0000-0000-0000-000000000044',
    'phase3-test-qr-token',
    '00000000-0000-0000-0000-000000000010',
    now(),
    null
  )$$,
  'P0001',
  'unknown_or_inactive_qr_token',
  'inactive room QR token is rejected'
);

update public.rooms
set is_active = true
where id = '00000000-0000-0000-0000-000000000020';

select throws_ok(
  $$select public.record_scan(
    '00000000-0000-0000-0000-000000000042',
    'phase3-test-qr-token',
    '00000000-0000-0000-0000-000000000011',
    now(),
    null
  )$$,
  '42501',
  'staff_not_assigned_to_room',
  'unassigned staff cannot record a room scan'
);

select throws_ok(
  $$select public.record_scan(
    '00000000-0000-0000-0000-000000000043',
    'phase3-test-qr-token',
    '00000000-0000-0000-0000-000000000010',
    now() + interval '10 minutes',
    null
  )$$,
  '22023',
  'scan_time_in_future',
  'implausibly future scan time is rejected'
);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000010';
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000010","role":"authenticated","app_metadata":{"role":"staff"}}';

select is(
  (select count(id) from public.rooms),
  1::bigint,
  'staff can see an assigned room'
);

select is(
  (select count(id) from public.scans),
  1::bigint,
  'staff can see their own scan'
);

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000011';
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000011","role":"authenticated","app_metadata":{"role":"staff"}}';

select is(
  (select count(id) from public.rooms),
  0::bigint,
  'unassigned staff cannot see another staff member room'
);

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000012';
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000012","role":"authenticated","app_metadata":{"role":"admin"}}';

select is(
  (select count(id) from public.profiles),
  3::bigint,
  'admin can read all profiles'
);

select is(
  (select count(id) from public.audit_log),
  1::bigint,
  'admin can read all audit events'
);

reset role;
set local request.jwt.claim.role = 'service_role';

select throws_ok(
  $$update public.audit_log set action = 'tampered' where scan_id = '00000000-0000-0000-0000-000000000040'$$,
  '55000',
  'audit_log is append-only',
  'audit log update is blocked'
);

select throws_ok(
  $$delete from public.audit_log where scan_id = '00000000-0000-0000-0000-000000000040'$$,
  '55000',
  'audit_log is append-only',
  'audit log delete is blocked'
);

select throws_ok(
  'truncate table public.audit_log',
  '55000',
  'audit_log is append-only',
  'audit log truncate is blocked'
);

alter table public.audit_log disable trigger audit_log_prevent_update_delete;
update public.audit_log
set hash = repeat('0', 64)
where scan_id = '00000000-0000-0000-0000-000000000040';
alter table public.audit_log enable trigger audit_log_prevent_update_delete;

select is(
  public.verify_audit_chain() ->> 'valid',
  'false',
  'audit verification detects tampering'
);

select * from finish();
rollback;
reset search_path;
