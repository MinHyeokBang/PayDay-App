-- PayDay 회원 탈퇴 (2026-12-05)
-- Supabase 대시보드 > SQL Editor > New query 에 붙여넣고 Run 하세요. 여러 번 실행해도 안전합니다.
-- 로그인한 본인 계정만 삭제합니다. 계정이 지워지면 프로필·기간·예산안·기록·시작 자산도 함께 지워집니다(on delete cascade).
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
