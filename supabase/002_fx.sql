-- PayDay 외화 기능 추가 (2026-12-05)
-- Supabase 대시보드 > SQL Editor > New query 에 붙여넣고 Run 하세요. 여러 번 실행해도 안전합니다.
alter table public.transactions
  add column if not exists currency  text          check (currency ~ '^[A-Z]{3}$'),  -- 외화 통화 코드 (원화면 비움)
  add column if not exists fx_amount numeric(20,4) check (fx_amount > 0),          -- 외화 금액 (예: 100.00 달러)
  add column if not exists fx_rate   numeric(20,6) check (fx_rate > 0),            -- 1 외화당 원화 환율
  add column if not exists fx_date   date;                                         -- 환율 기준일
