-- PayDay 데이터베이스 설정 (1단계)
-- Supabase 대시보드 > SQL Editor > New query 에 전체를 붙여넣고 Run 하세요.
-- 모든 표는 로그인한 본인(user_id = auth.uid())의 행만 읽고 쓸 수 있습니다.

-- 1) 프로필: 닉네임, 월 순환 시작일
create table if not exists public.profiles (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  nickname   text not null check (char_length(nickname) between 1 and 20),
  cycle_day  smallint not null check (cycle_day between 1 and 31),
  created_at timestamptz not null default now()
);

-- 2) 기간: 매월 X일 ~ 다음 달 X-1일
create table if not exists public.periods (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  start_date date not null,
  end_date   date not null check (end_date >= start_date),
  created_at timestamptz not null default now(),
  unique (user_id, start_date)
);

-- 3) 예산안 항목: 수입(income) / 고정지출(fixed) / 변동지출(variable) / 저축·투자(saving)
create table if not exists public.budget_items (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  period_id   uuid not null references public.periods(id) on delete cascade,
  kind        text not null check (kind in ('income','fixed','variable','saving')),
  name        text not null check (char_length(name) between 1 and 30),
  is_custom   boolean not null default false,
  amount      bigint not null default 0 check (amount >= 0),
  carry_in    bigint not null default 0 check (carry_in >= 0),   -- 지난 기간에서 넘어온 이월액
  carried_out bigint not null default 0 check (carried_out >= 0),-- 다음 기간으로 넘긴 이월액
  sort        integer not null default 0,
  created_at  timestamptz not null default now(),
  unique (period_id, kind, name)
);

-- 4) 수입·지출 기록
create table if not exists public.transactions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  period_id  uuid not null references public.periods(id) on delete cascade,
  item_id    uuid references public.budget_items(id) on delete set null,
  type       text not null check (type in ('income','expense')),
  date       date not null,
  amount     bigint not null check (amount > 0),
  memo       text check (char_length(memo) <= 100),
  created_at timestamptz not null default now()
);

create index if not exists budget_items_period_idx on public.budget_items (period_id);
create index if not exists transactions_period_idx on public.transactions (period_id, date);
create index if not exists periods_user_idx on public.periods (user_id, start_date);

-- 기타(직접입력) 항목은 세부 탭(kind)마다 최대 10개
create or replace function public.limit_custom_items()
returns trigger language plpgsql as $$
begin
  if new.is_custom and (
    select count(*) from public.budget_items
    where period_id = new.period_id and kind = new.kind and is_custom and id <> new.id
  ) >= 10 then
    raise exception '기타 항목은 탭마다 최대 10개까지 추가할 수 있어요' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists budget_items_custom_limit on public.budget_items;
create trigger budget_items_custom_limit
  before insert or update on public.budget_items
  for each row execute function public.limit_custom_items();

-- 행 단위 보안(RLS): 본인 데이터만
alter table public.profiles     enable row level security;
alter table public.periods      enable row level security;
alter table public.budget_items enable row level security;
alter table public.transactions enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "own periods" on public.periods;
create policy "own periods" on public.periods
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "own budget items" on public.budget_items;
create policy "own budget items" on public.budget_items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.periods p where p.id = period_id and p.user_id = (select auth.uid()))
  );

drop policy if exists "own transactions" on public.transactions;
create policy "own transactions" on public.transactions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.periods p where p.id = period_id and p.user_id = (select auth.uid()))
    and (item_id is null or exists (
      select 1 from public.budget_items b where b.id = item_id and b.user_id = (select auth.uid())))
  );

-- 로그인한 사용자에게만 표 접근 허용 (로그인 안 한 사람은 접근 불가)
revoke all on public.profiles, public.periods, public.budget_items, public.transactions from anon;
grant select, insert, update, delete
  on public.profiles, public.periods, public.budget_items, public.transactions
  to authenticated;
