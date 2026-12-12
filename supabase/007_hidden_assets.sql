-- PayDay 총자산에서 뺄 자산 고르기 (2026-12-12)
-- Supabase 대시보드 > SQL Editor > New query 에 붙여넣고 Run 하세요. 여러 번 실행해도 안전합니다.
-- 프로필에 '총자산에서 제외할 자산 이름 목록'을 저장할 칸을 추가합니다.
alter table public.profiles
  add column if not exists hidden_assets text[] not null default '{}';
