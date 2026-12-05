-- PayDay 시작 자산 (앱을 쓰기 전에 이미 모아 둔 자산) (2026-12-05)
-- Supabase 대시보드 > SQL Editor > New query 에 붙여넣고 Run 하세요. 여러 번 실행해도 안전합니다.
create table if not exists public.opening_assets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 30),
  amount     bigint not null default 0 check (amount >= 0),           -- 원화 금액
  currency   text check (currency ~ '^[A-Z]{3}$'),                    -- 외화면 통화 코드
  fx_amount  numeric(20,4) check (fx_amount > 0),                     -- 외화 금액
  as_of      date not null default current_date,                      -- 기준일
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
alter table public.opening_assets enable row level security;
drop policy if exists "own opening assets" on public.opening_assets;
create policy "own opening assets" on public.opening_assets
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on public.opening_assets from anon;
grant select, insert, update, delete on public.opening_assets to authenticated;
