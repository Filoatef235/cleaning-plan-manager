create extension if not exists pgcrypto with schema extensions;

create or replace function public.is_valid_weekday_set(p_days smallint[])
returns boolean
language sql
immutable
strict
set search_path = ''
as $$
  select cardinality(p_days) between 1 and 7
    and p_days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]
    and cardinality(p_days) = (
      select count(distinct day_value)
      from unnest(p_days) as day_value
    );
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  role text not null default 'staff' check (role in ('staff', 'admin')),
  created_at timestamptz not null default now()
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  floor integer not null,
  qr_token text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.cleaning_schedules (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  assigned_to uuid not null references public.profiles(id),
  frequency text not null check (frequency in ('daily', 'weekly', 'custom')),
  days_of_week smallint[],
  window_start time not null,
  window_end time not null,
  is_active boolean not null default true,
  constraint cleaning_schedules_window_order check (window_start < window_end),
  constraint cleaning_schedules_days check (
    (frequency = 'daily' and days_of_week is null)
    or (
      frequency = 'weekly'
      and days_of_week is not null
      and cardinality(days_of_week) = 1
      and days_of_week <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]
    )
    or (
      frequency = 'custom'
      and days_of_week is not null
      and public.is_valid_weekday_set(days_of_week)
    )
  )
);

create table public.scans (
  id uuid primary key,
  room_id uuid not null references public.rooms(id),
  user_id uuid not null references public.profiles(id),
  scanned_at timestamptz not null,
  synced_at timestamptz not null default now(),
  checklist jsonb,
  photo_url text,
  constraint scans_checklist_array check (
    checklist is null or jsonb_typeof(checklist) = 'array'
  )
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  scan_id uuid not null references public.scans(id),
  actor_id uuid not null,
  action text not null,
  created_at timestamptz not null default now(),
  prev_hash text not null,
  hash text not null,
  constraint audit_log_prev_hash_format check (prev_hash ~ '^[0-9a-f]{64}$'),
  constraint audit_log_hash_format check (hash ~ '^[0-9a-f]{64}$')
);

create index cleaning_schedules_assigned_active_idx
  on public.cleaning_schedules (assigned_to, room_id)
  where is_active;

create index cleaning_schedules_room_active_idx
  on public.cleaning_schedules (room_id)
  where is_active;

create index scans_user_scanned_at_idx
  on public.scans (user_id, scanned_at desc, id desc);

create index scans_room_scanned_at_idx
  on public.scans (room_id, scanned_at desc, id desc);

create index audit_log_scan_id_idx
  on public.audit_log (scan_id);

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name, role)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'name', ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Staff'
    ),
    'staff'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.cleaning_schedules enable row level security;
alter table public.scans enable row level security;
alter table public.audit_log enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'scan-photos',
  'scan-photos',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
