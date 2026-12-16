-- PayDay 화면 설정·항목 색을 계정에 저장 (2026-12-16)
-- Supabase 대시보드 > SQL Editor > New query 에 붙여넣고 Run 하세요. 여러 번 실행해도 안전합니다.
-- 색상 테마, 화면 모드, 글씨체, 항목별 그래프 색을 저장할 칸을 프로필에 추가합니다.
-- (profiles 테이블에 이미 RLS가 걸려 있어 각자 자기 설정만 읽고 쓸 수 있습니다.)
alter table public.profiles
  add column if not exists ui jsonb not null default '{}'::jsonb;
