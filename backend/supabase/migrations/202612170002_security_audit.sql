create or replace function public.jwt_app_role()
returns text
language sql
stable
set search_path = ''
as $$
  select auth.jwt() -> 'app_metadata' ->> 'role';
$$;

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  user_role text;
  claims jsonb;
begin
  select profiles.role
  into user_role
  from public.profiles
  where profiles.id = (event ->> 'user_id')::uuid;

  claims := coalesce(event -> 'claims', '{}'::jsonb);
  claims := jsonb_set(
    claims,
    '{app_metadata,role}',
    to_jsonb(coalesce(user_role, 'staff')),
    true
  );
  return jsonb_set(event, '{claims}', claims, true);
end;
$$;

create or replace function public.audit_entry_hash(
  p_prev_hash text,
  p_scan_id uuid,
  p_actor_id uuid,
  p_action text,
  p_created_at timestamptz
)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select encode(
    extensions.digest(
      convert_to(
        p_prev_hash || '|' ||
        p_scan_id::text || '|' ||
        p_actor_id::text || '|' ||
        p_action || '|' ||
        to_char(p_created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );
$$;

create or replace function public.set_audit_entry_hash()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous_hash text;
begin
  perform pg_advisory_xact_lock(1262637391, 1);

  select audit_log.hash
  into previous_hash
  from public.audit_log
  order by audit_log.id desc
  limit 1;

  new.prev_hash := coalesce(
    previous_hash,
    '0000000000000000000000000000000000000000000000000000000000000000'
  );
  new.created_at := coalesce(new.created_at, clock_timestamp());
  new.hash := public.audit_entry_hash(
    new.prev_hash,
    new.scan_id,
    new.actor_id,
    new.action,
    new.created_at
  );
  return new;
end;
$$;

create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using
    errcode = '55000',
    message = 'audit_log is append-only';
end;
$$;

create trigger audit_log_set_hash
before insert on public.audit_log
for each row execute function public.set_audit_entry_hash();

create trigger audit_log_prevent_update_delete
before update or delete on public.audit_log
for each row execute function public.prevent_audit_log_mutation();

create trigger audit_log_prevent_truncate
before truncate on public.audit_log
for each statement execute function public.prevent_audit_log_mutation();

create or replace function public.record_scan(
  p_scan_id uuid,
  p_qr_token text,
  p_user_id uuid,
  p_scanned_at timestamptz,
  p_checklist jsonb default null
)
returns public.scans
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_room_id uuid;
  existing_scan public.scans;
begin
  if p_scan_id is null or p_user_id is null or p_scanned_at is null then
    raise exception using errcode = '22023', message = 'scan_fields_required';
  end if;

  if p_checklist is not null and jsonb_typeof(p_checklist) <> 'array' then
    raise exception using errcode = '22023', message = 'checklist_must_be_array';
  end if;

  if p_scanned_at > clock_timestamp() + interval '5 minutes' then
    raise exception using errcode = '22023', message = 'scan_time_in_future';
  end if;

  perform pg_advisory_xact_lock(1262637391, 1);

  select scans.*
  into existing_scan
  from public.scans
  where scans.id = p_scan_id;

  if found then
    if existing_scan.user_id <> p_user_id then
      raise exception using errcode = '42501', message = 'scan_id_conflict';
    end if;
    return existing_scan;
  end if;

  select rooms.id
  into target_room_id
  from public.rooms
  where rooms.qr_token = p_qr_token
    and rooms.is_active;

  if target_room_id is null then
    raise exception using errcode = 'P0001', message = 'unknown_or_inactive_qr_token';
  end if;

  if not exists (
    select 1
    from public.profiles
    where profiles.id = p_user_id
  ) then
    raise exception using errcode = '23503', message = 'profile_not_found';
  end if;

  if not exists (
    select 1
    from public.cleaning_schedules
    where cleaning_schedules.room_id = target_room_id
      and cleaning_schedules.assigned_to = p_user_id
      and cleaning_schedules.is_active
  ) then
    raise exception using errcode = '42501', message = 'staff_not_assigned_to_room';
  end if;

  insert into public.scans (id, room_id, user_id, scanned_at, checklist)
  values (p_scan_id, target_room_id, p_user_id, p_scanned_at, p_checklist)
  on conflict (id) do nothing
  returning scans.* into existing_scan;

  if not found then
    select scans.*
    into existing_scan
    from public.scans
    where scans.id = p_scan_id;
    if existing_scan.user_id <> p_user_id then
      raise exception using errcode = '42501', message = 'scan_id_conflict';
    end if;
    return existing_scan;
  end if;

  insert into public.audit_log (scan_id, actor_id, action)
  values (existing_scan.id, p_user_id, 'scan_recorded');

  return existing_scan;
end;
$$;

create or replace function public.verify_audit_chain()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  entry record;
  expected_previous_hash text := '0000000000000000000000000000000000000000000000000000000000000000';
  expected_hash text;
  checked_count integer := 0;
begin
  if auth.role() <> 'service_role' and public.jwt_app_role() <> 'admin' then
    raise exception using errcode = '42501', message = 'admin_required';
  end if;

  for entry in
    select audit_log.id, audit_log.scan_id, audit_log.actor_id, audit_log.action,
           audit_log.created_at, audit_log.prev_hash, audit_log.hash
    from public.audit_log
    order by audit_log.id
  loop
    expected_hash := public.audit_entry_hash(
      expected_previous_hash,
      entry.scan_id,
      entry.actor_id,
      entry.action,
      entry.created_at
    );

    if entry.prev_hash <> expected_previous_hash or entry.hash <> expected_hash then
      return jsonb_build_object(
        'valid', false,
        'checked', checked_count + 1,
        'brokenAt', entry.id
      );
    end if;

    expected_previous_hash := entry.hash;
    checked_count := checked_count + 1;
  end loop;

  return jsonb_build_object('valid', true, 'checked', checked_count);
end;
$$;

grant usage on schema public to authenticated, service_role, supabase_auth_admin;
grant all privileges on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant select on public.profiles to supabase_auth_admin;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;

grant execute on function public.jwt_app_role() to authenticated, service_role;
revoke execute on function public.jwt_app_role() from public, anon;

revoke all on public.profiles, public.rooms, public.cleaning_schedules,
  public.scans, public.audit_log from anon, authenticated;

grant select (id, name, role, created_at) on public.profiles to authenticated;
grant select (id, name, floor, is_active, created_at) on public.rooms to authenticated;
grant select (
  id, room_id, assigned_to, frequency, days_of_week, window_start, window_end, is_active
) on public.cleaning_schedules to authenticated;
grant select (id, room_id, user_id, scanned_at, synced_at, checklist, photo_url)
  on public.scans to authenticated;
grant select on public.audit_log to authenticated;

create policy profiles_read_self_or_admin
on public.profiles
for select to authenticated
using (id = (select auth.uid()) or public.jwt_app_role() = 'admin');

create policy rooms_read_assigned_or_admin
on public.rooms
for select to authenticated
using (
  public.jwt_app_role() = 'admin'
  or exists (
    select 1
    from public.cleaning_schedules
    where cleaning_schedules.room_id = rooms.id
      and cleaning_schedules.assigned_to = (select auth.uid())
      and cleaning_schedules.is_active
  )
);

create policy schedules_read_assigned_or_admin
on public.cleaning_schedules
for select to authenticated
using (
  assigned_to = (select auth.uid())
  or public.jwt_app_role() = 'admin'
);

create policy scans_read_self_or_admin
on public.scans
for select to authenticated
using (
  user_id = (select auth.uid())
  or public.jwt_app_role() = 'admin'
);

create policy audit_log_read_admin
on public.audit_log
for select to authenticated
using (public.jwt_app_role() = 'admin');

grant execute on function public.record_scan(uuid, text, uuid, timestamptz, jsonb)
  to service_role;
revoke execute on function public.record_scan(uuid, text, uuid, timestamptz, jsonb)
  from public, anon, authenticated;

grant execute on function public.verify_audit_chain() to authenticated, service_role;
revoke execute on function public.verify_audit_chain() from public, anon;
