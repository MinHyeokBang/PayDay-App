-- PayDay 예산안 통장 태그 (2026-12-15)
-- Supabase 대시보드 > SQL Editor > New query 에 붙여넣고 Run 하세요. 여러 번 실행해도 안전합니다.
-- 프로필: 태그 사용 여부, 내 통장 이름 목록 / 예산안 항목: 붙인 통장 태그
alter table public.profiles
  add column if not exists use_tags boolean not null default false,
  add column if not exists accounts text[] not null default '{}';
alter table public.budget_items
  add column if not exists account text check (account is null or char_length(account) between 1 and 20);
