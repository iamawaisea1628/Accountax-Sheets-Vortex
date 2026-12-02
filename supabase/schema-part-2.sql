-- Accountax – database setup, part 2 (everything after the entry sheet).
--
-- Run order on a NEW Supabase project:
--   1. supabase/schema.sql          (profiles, offices, shifts, entries)
--   2. supabase/schema-part-2.sql   (this file)
--
-- Where this file comes from: the original part-2 SQL was pasted into Supabase
-- from a chat and never saved in the repository. This file was rebuilt from what
-- the app's code reads and writes (Dec 2026). Table and column names, the four
-- database functions and their outputs are exactly what the code expects. Lines
-- marked "GUESS:" are choices the code does not pin down (column types, defaults,
-- who may do what). Compare them with the live database before relying on them.
--
-- Running it on the LIVE database is not needed and not advised until it has
-- been compared: it replaces the four functions and the row-level security
-- policies with the versions below. It is safe to run more than once on a new
-- project.

-- ---------------------------------------------------------------------------
-- Roles: admin, manager, service (an outside service partner using /portal)
-- ---------------------------------------------------------------------------

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin','manager','service'));

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

-- Admin or manager: the office team. Service users are not staff.
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('admin','manager'));
$$;

-- ---------------------------------------------------------------------------
-- Lists: accounts, groups, service offices, plus "active" on offices and shifts
-- ---------------------------------------------------------------------------

create table if not exists public.accounts (
  id bigint generated always as identity primary key,
  name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.groups (
  id bigint generated always as identity primary key,
  name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Offices used on the Service sheet. A service is linked to one by name.
create table if not exists public.service_offices (
  id bigint generated always as identity primary key,
  name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.offices add column if not exists active boolean not null default true;
alter table public.shifts  add column if not exists active boolean not null default true;

-- ---------------------------------------------------------------------------
-- Shift closing: one saved closing figure per account, per date and shift
-- ---------------------------------------------------------------------------

create table if not exists public.closings (
  id bigint generated always as identity primary key,
  closing_date date not null,
  shift text not null,
  account_name text not null,
  opening numeric(12,2) not null default 0,     -- last closing before this shift
  closing numeric(12,2) not null,               -- the figure the manager typed
  balance numeric(12,2) not null default 0,     -- movement worked out from entries
  difference numeric(12,2) not null default 0,  -- closing - (opening + balance)
  sums jsonb,                                   -- per-status totals (lib/closing.ts Sums)
  manager_id uuid references public.profiles(id) on delete set null,
  manager_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (closing_date, shift, account_name)    -- the app saves with upsert on these three
);
create index if not exists closings_date_idx on public.closings (closing_date desc);

drop trigger if exists closings_touch on public.closings;
create trigger closings_touch before update on public.closings
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Services, screenshot submissions and commission withdrawals
-- ---------------------------------------------------------------------------

create table if not exists public.services (
  id bigint generated always as identity primary key,
  name text not null unique,                    -- GUESS: unique
  office text not null,                         -- matches entries.office on Service entries
  commission_type text not null default 'percent' check (commission_type in ('percent','fixed','none')),
  commission_value numeric(12,2) not null default 0,  -- percent rate, or $ per deposit
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists service_id bigint references public.services(id) on delete set null;

create or replace function public.my_service_id() returns bigint
language sql stable security definer set search_path = public as $$
  select service_id from public.profiles where id = auth.uid() and role = 'service';
$$;

create table if not exists public.submissions (
  id bigint generated always as identity primary key,
  service_id bigint not null references public.services(id) on delete cascade,  -- GUESS: cascade
  image_path text not null,                     -- path in the "screenshots" bucket: <service_id>/<uuid>.jpg
  amount numeric(12,2),
  customer_name text,
  note text,
  status text not null default 'pending' check (status in ('pending','entered','rejected')),
  staff_note text,
  handled_by uuid references public.profiles(id) on delete set null,
  handled_name text,
  handled_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists submissions_service_idx on public.submissions (service_id, created_at desc);
create index if not exists submissions_status_idx on public.submissions (status);

create table if not exists public.withdrawals (
  id bigint generated always as identity primary key,
  service_id bigint not null references public.services(id) on delete cascade,  -- GUESS: cascade
  amount numeric(12,2) not null check (amount > 0),
  details text,                                 -- where the service wants to be paid
  status text not null default 'pending' check (status in ('pending','approved','paid','rejected')),
  staff_note text,
  handled_by uuid references public.profiles(id) on delete set null,
  handled_name text,
  handled_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists withdrawals_service_idx on public.withdrawals (service_id, created_at desc);
create index if not exists withdrawals_status_idx on public.withdrawals (status);

-- ---------------------------------------------------------------------------
-- Database functions the app calls with .rpc()
-- ---------------------------------------------------------------------------

-- Summaries page: each account's latest saved closing before a date.
-- "Latest" = newest closing_date, then the latest shift (shifts are ordered by id,
-- the same order Shift closing uses), then the newest row.
create or replace function public.opening_balances(p_before date)
returns table (account_name text, closing numeric)
language sql stable security invoker set search_path = public as $$
  select distinct on (c.account_name) c.account_name, c.closing
  from public.closings c
  left join public.shifts s on s.name = c.shift
  where c.closing_date < p_before
  order by c.account_name, c.closing_date desc, s.id desc nulls last, c.id desc;
$$;

-- Services page (staff: every service) and portal (service user: only their own).
-- Commission comes from Service-sheet entries whose Office is the service's office.
-- GUESS: totals are all-time, "Deposit" and "Redeem" statuses only, and
-- "withdrawn" counts every request that is not rejected (pending, approved, paid),
-- which matches the portal label "Withdrawn or requested".
create or replace function public.service_summary()
returns table (
  service_id bigint, name text, office text, commission_type text, commission_value numeric,
  deposit_count bigint, deposits numeric, redeems numeric, commission numeric, withdrawn numeric, available numeric
)
language sql stable security definer set search_path = public as $$
  with mine as (
    select s.* from public.services s
    where public.is_staff() or s.id = public.my_service_id()
  ), e as (
    select m.id,
           count(*) filter (where en.status = 'Deposit')                as deposit_count,
           coalesce(sum(en.amount) filter (where en.status = 'Deposit'), 0) as deposits,
           coalesce(sum(en.amount) filter (where en.status = 'Redeem'), 0)  as redeems
    from mine m
    left join public.entries en on en.entry_type = 'service' and en.office = m.office
    group by m.id
  ), w as (
    select wd.service_id, coalesce(sum(wd.amount), 0) as withdrawn
    from public.withdrawals wd
    where wd.status <> 'rejected' and wd.service_id in (select id from mine)
    group by wd.service_id
  ), c as (
    select m.id,
           round(case m.commission_type
                   when 'percent' then e.deposits * m.commission_value / 100
                   when 'fixed'   then e.deposit_count * m.commission_value
                   else 0 end, 2) as commission
    from mine m join e on e.id = m.id
  )
  select m.id, m.name, m.office, m.commission_type, m.commission_value,
         e.deposit_count, e.deposits, e.redeems, c.commission,
         coalesce(w.withdrawn, 0), c.commission - coalesce(w.withdrawn, 0)
  from mine m
  join e on e.id = m.id
  join c on c.id = m.id
  left join w on w.service_id = m.id
  order by m.name;
$$;

-- Portal "My entries": the signed-in service's Service-sheet rows, newest first.
-- Service users cannot read the entries table directly; this hands them only their own rows.
create or replace function public.service_entries(p_from date default null, p_to date default null)
returns table (id bigint, entry_date date, customer_name text, amount numeric, status text, shift text, remarks text)
language sql stable security definer set search_path = public as $$
  select en.id, en.entry_date, en.customer_name, en.amount, en.status, en.shift, en.remarks
  from public.entries en
  join public.services s on s.id = public.my_service_id()
  where en.entry_type = 'service'
    and en.office = s.office
    and (p_from is null or en.entry_date >= p_from)
    and (p_to   is null or en.entry_date <= p_to)
  order by en.entry_date desc, en.id desc
  limit 2000;                                   -- GUESS: cap
$$;

-- Portal "Request withdrawal": checks the amount against what is available.
create or replace function public.request_withdrawal(p_amount numeric, p_details text)
returns bigint
language plpgsql volatile security definer set search_path = public as $$
declare
  v_service bigint := public.my_service_id();
  v_available numeric;
  v_id bigint;
begin
  if v_service is null then
    raise exception 'Only a service login can request a withdrawal.';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Enter an amount above zero.';
  end if;
  -- One request at a time per service, so two quick clicks can't both pass the check.
  perform 1 from public.services where id = v_service for update;
  select available into v_available from public.service_summary() where service_id = v_service;
  if p_amount > coalesce(v_available, 0) then
    raise exception 'You can withdraw up to $%.', to_char(greatest(coalesce(v_available, 0), 0), 'FM999,999,990.00');
  end if;
  insert into public.withdrawals (service_id, amount, details, created_by)
  values (v_service, round(p_amount, 2), nullif(trim(p_details), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

revoke execute on function public.opening_balances(date), public.service_summary(),
  public.service_entries(date, date), public.request_withdrawal(numeric, text) from public, anon;
grant execute on function public.opening_balances(date), public.service_summary(),
  public.service_entries(date, date), public.request_withdrawal(numeric, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- GUESS (all of this section): rules read from how the app behaves. Staff =
-- admin or manager. Managers can add list items and switch them on/off; only
-- the admin deletes. Only the admin edits services and handles withdrawals.
-- Any staff member can mark a screenshot entered or rejected.
-- ---------------------------------------------------------------------------

-- Service users must not see the whole entry sheet or add entries, so the
-- part-1 entry and profile policies are tightened from "any signed-in user" to staff.
drop policy if exists "entries read"   on public.entries;
drop policy if exists "entries insert" on public.entries;
drop policy if exists "entries update" on public.entries;
drop policy if exists "entries delete" on public.entries;
create policy "entries read"   on public.entries for select to authenticated using (public.is_staff());
create policy "entries insert" on public.entries for insert to authenticated
  with check (public.is_admin() or (public.is_staff() and manager_id = auth.uid()));
create policy "entries update" on public.entries for update to authenticated
  using (public.is_admin() or (public.is_staff() and manager_id = auth.uid()))
  with check (public.is_admin() or (public.is_staff() and manager_id = auth.uid()));
create policy "entries delete" on public.entries for delete to authenticated
  using (public.is_admin() or (public.is_staff() and manager_id = auth.uid()));

drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select to authenticated
  using (public.is_staff() or id = auth.uid());

-- Lists. Part 1 let only the admin write offices and shifts; managers now add and hide items too.
do $$
declare t text;
begin
  foreach t in array array['accounts','groups','service_offices','offices','shifts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s read" on public.%I', t, t);
    execute format('drop policy if exists "%s admin" on public.%I', t, t);
    execute format('drop policy if exists "%s insert" on public.%I', t, t);
    execute format('drop policy if exists "%s update" on public.%I', t, t);
    execute format('drop policy if exists "%s delete" on public.%I', t, t);
    execute format('create policy "%s read" on public.%I for select to authenticated using (public.is_staff())', t, t);
    execute format('create policy "%s insert" on public.%I for insert to authenticated with check (public.is_staff())', t, t);
    execute format('create policy "%s update" on public.%I for update to authenticated using (public.is_staff()) with check (public.is_staff())', t, t);
    execute format('create policy "%s delete" on public.%I for delete to authenticated using (public.is_admin())', t, t);
  end loop;
end $$;

alter table public.closings enable row level security;
drop policy if exists "closings read"   on public.closings;
drop policy if exists "closings insert" on public.closings;
drop policy if exists "closings update" on public.closings;
drop policy if exists "closings delete" on public.closings;
create policy "closings read"   on public.closings for select to authenticated using (public.is_staff());
create policy "closings insert" on public.closings for insert to authenticated with check (public.is_staff());
create policy "closings update" on public.closings for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "closings delete" on public.closings for delete to authenticated using (public.is_admin());

alter table public.services enable row level security;
drop policy if exists "services read"  on public.services;
drop policy if exists "services admin" on public.services;
create policy "services read"  on public.services for select to authenticated
  using (public.is_staff() or id = public.my_service_id());
create policy "services admin" on public.services for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

alter table public.submissions enable row level security;
drop policy if exists "submissions read"   on public.submissions;
drop policy if exists "submissions insert" on public.submissions;
drop policy if exists "submissions update" on public.submissions;
drop policy if exists "submissions delete" on public.submissions;
create policy "submissions read"   on public.submissions for select to authenticated
  using (public.is_staff() or service_id = public.my_service_id());
create policy "submissions insert" on public.submissions for insert to authenticated
  with check (service_id = public.my_service_id() and status = 'pending' and created_by = auth.uid());
create policy "submissions update" on public.submissions for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy "submissions delete" on public.submissions for delete to authenticated using (public.is_admin());

-- Service users add withdrawals only through request_withdrawal(), never directly.
alter table public.withdrawals enable row level security;
drop policy if exists "withdrawals read"   on public.withdrawals;
drop policy if exists "withdrawals update" on public.withdrawals;
drop policy if exists "withdrawals delete" on public.withdrawals;
create policy "withdrawals read"   on public.withdrawals for select to authenticated
  using (public.is_staff() or service_id = public.my_service_id());
create policy "withdrawals update" on public.withdrawals for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "withdrawals delete" on public.withdrawals for delete to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Storage: private "screenshots" bucket, one folder per service (<service_id>/...)
-- The app shows images through short-lived signed links, so the bucket stays private.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('screenshots', 'screenshots', false)
on conflict (id) do update set public = false;

drop policy if exists "screenshots read"   on storage.objects;
drop policy if exists "screenshots upload" on storage.objects;
drop policy if exists "screenshots delete" on storage.objects;
create policy "screenshots read" on storage.objects for select to authenticated
  using (bucket_id = 'screenshots'
         and (public.is_staff() or (storage.foldername(name))[1] = public.my_service_id()::text));
create policy "screenshots upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'screenshots' and (storage.foldername(name))[1] = public.my_service_id()::text);
-- The portal deletes its own upload if saving the submission fails.
create policy "screenshots delete" on storage.objects for delete to authenticated
  using (bucket_id = 'screenshots'
         and (public.is_admin() or (storage.foldername(name))[1] = public.my_service_id()::text));
