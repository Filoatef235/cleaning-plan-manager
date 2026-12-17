create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(11);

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

select * from finish();
reset search_path;
