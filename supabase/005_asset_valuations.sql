-- PayDay 자산 평가액 (기간 마감 때 CMA·ETF·주식 등 변동 자산의 평가 금액 기록) (2026-12-05)
-- Supabase 대시보드 > SQL Editor > New query 에 붙여넣고 Run 하세요. 여러 번 실행해도 안전합니다.
create table if not exists public.asset_valuations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  period_id  uuid not null references public.periods(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 30),
  value      bigint not null check (value >= 0),                      -- 기간 말 평가 금액 (원)
  created_at timestamptz not null default now(),
  unique (period_id, name)
);
alter table public.asset_valuations enable row level security;
drop policy if exists "own valuations" on public.asset_valuations;
create policy "own valuations" on public.asset_valuations
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.periods p where p.id = period_id and p.user_id = (select auth.uid()))
  );
revoke all on public.asset_valuations from anon;
grant select, insert, update, delete on public.asset_valuations to authenticated;
