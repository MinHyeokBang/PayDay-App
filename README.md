# PayDay

월급날부터 다음 월급날까지 한 달 예산을 관리하는 아이폰 홈 화면용 웹앱(PWA)입니다.

- 기획서: [docs/PLAN.md](docs/PLAN.md)
- 데이터베이스 설정: [supabase/schema.sql](supabase/schema.sql) (Supabase SQL Editor에서 실행)
- 호스팅: Vercel (빌드 없이 정적 파일 그대로 배포)

## 구조

| 경로 | 내용 |
|---|---|
| `index.html` | 앱 진입점 |
| `js/app.js` | 화면과 로직 (로그인, 첫 설정, 예산안) |
| `js/config.js` | Supabase 주소와 공개용 키 |
| `css/app.css` | 스타일 |
| `sw.js`, `manifest.webmanifest`, `icons/` | 홈 화면 설치·오프라인용 |

## 진행 상황

- [x] 1단계: 이메일 로그인, 닉네임·월급날 설정, 예산안 탭, 새 기간 시 예산안 복사
- [x] 2단계: 수입 탭, 지출 탭(달력 + 현황), 지난 기간 이동
- [x] 3단계: 기록보기 탭, 항목 선택·전체 이월, 이월 취소
- [x] 외화 기록 (환율 자동 조회, 원화 금액 수정 가능) — supabase/002_fx.sql 실행 필요
- [x] 시작 자산 입력 (첫 설정 다음 단계, 설정에서 수정) — supabase/003_opening_assets.sql 실행 필요
- [x] 회원 탈퇴 (확인 후 계정·데이터 삭제) — supabase/004_delete_account.sql 실행 필요
- [x] 자산 평가: 외화 자동(오늘 환율), 기간 말 평가액 입력, 원금·수익률 — supabase/005_asset_valuations.sql 실행 필요
- [x] 기간 정산 화면 (스토리형 5컷, 기간이 끝난 뒤 첫 실행 때 자동 표시)
- [x] 저축·투자에서 꺼내기 (순저축 계산) — supabase/006_withdraw.sql 실행 필요
- [x] 총자산에 넣을 자산 고르기 — supabase/007_hidden_assets.sql 실행 필요
- [x] 예산안 통장 태그 (설정에서 켜기, 통장별 예산 합계) — supabase/008_account_tags.sql 실행 필요
- [ ] 카카오 로그인
