-- PayDay 저축·투자에서 꺼내기 (2026-12-07)
-- Supabase 대시보드 > SQL Editor > New query 에 붙여넣고 Run 하세요. 여러 번 실행해도 안전합니다.
-- 기록 종류에 'withdraw'(저축·투자 자산에서 꺼내 입출금 통장으로 옮긴 돈)를 추가합니다.
alter table public.transactions drop constraint if exists transactions_type_check;
alter table public.transactions add constraint transactions_type_check
  check (type in ('income', 'expense', 'withdraw'));
