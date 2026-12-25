# Vocalog 개발 지침

보컬 선생님과 수강생이 녹음, 파일, 텍스트와 음성 피드백을 주고받는 한국어 모바일·데스크톱 PWA다. 초기 사용자의 조작 수와 운영 비용을 줄인다.

- React, strict TypeScript, Vite를 사용한다. 화면은 src, Supabase SQL은 supabase/migrations, 서버 함수는 supabase/functions에 둔다. npm run check와 npm run build를 실행하고 UI를 변경하면 tests/ui.mjs를 실행한다.
- Supabase Auth UUID로 사용자를 식별한다. 일반 계정은 최초 가입 시 역할을 고정한다. studio_operator에 등록된 단일 UUID만 operator_profile RPC로 세션의 활성 회원을 전환한다. 녹음 및 연결 권한에는 practice_actor()를 사용하며 인증과 복구에는 auth.uid()를 사용한다. 개인 연습실은 회원 UUID로, 두 사람의 피드백은 연결 UUID로 구분한다. 수락하면 1:1 게시판이 열린다. 개인 녹음은 기본 비공개다. 수강생이 직접 게시판에 올리거나 share_recording으로 지정한 연결에만 공유한다. board_shares가 기존 공개 관계를 보존한다. 수락 날짜로 공개 여부를 추론하지 않는다. 연결 해제 시 개인 녹음은 유지한다. 새 API는 역할, 연결, 소유자, 만료 조건을 서버에서 검증한다.
- Private Storage에만 업로드한다. 파일 읽기는 사용자 JWT로 RLS를 통과한 경로만 Edge Function에서 허용한다. 브라우저에 관리자 키를 제공하거나 장기 서명 URL을 발행하지 않는다.
- 모든 음성은 Storage 생성 시각부터 최대 14일이다. 만료 시 즉시 읽기를 차단하고 Cron이 Storage API로 삭제한다. 실패한 항목은 다음 실행에서 재시도한다. Storage 테이블을 직접 수정하지 않는다.
- 기존 배포의 마이그레이션을 덮어쓰지 않는다. 사용자 데이터 삭제, 요금제 변경 및 유료 리소스 생성에는 사전 승인이 필요하다. 비밀 값은 커밋하거나 로그에 출력하지 않는다.

## 작업을 시작할 때

- docs/ARCHITECTURE.md에서 담당 모듈을 찾는다. DB 변경은 docs/DATABASE.md와 docs/SECURITY.md를 먼저 확인한다. 테스트 절차는 docs/TESTING.md를 따른다.
- 게시물 유형은 posts.kind, 자동 제목은 automatic_title, 확인 상태는 post_reads를 사용한다. 문구나 닉네임으로 역할, 제목 유형, 확인 여부를 추측하지 않는다.
- src/types/database.ts는 생성 파일이다. SQL 변경 후 다시 생성한다. JSON RPC 응답은 services/studioPage.ts에서 검증한다. 표시 상수는 src/config.ts에 모으고 실제 권한과 한도는 DB에서 강제한다.
- npm run check, npm run build, npm test 순서로 검사한다. npm test가 로컬 서버와 모의 데이터를 준비한다. 운영 권한이 필요한 테스트는 CI에 넣지 않는다.

## 주석과 커밋 본문

- 주석은 클래스·함수의 역할이나 변수가 나타내는 값과 단위를 짧게 설명할 때 쓴다. 이름과 타입으로 충분히 알 수 있는 내용은 반복하지 않는다.
- 변경의 주된 맥락은 Git 커밋 본문에 남긴다. 의미 있는 변경 단위로 커밋을 나누고 제목과 본문은 한국어로 작성한다.
- 제목에는 변경 사항을 요약한다. 본문에는 해결하려던 문제와 해당 방식을 선택한 이유, 수행한 검증과 결과를 적는다. 실제로 검토한 대안과 제외 이유, 호환성에 미치는 영향이나 남은 제약이 있으면 함께 기록한다.
- 기존 설계를 바꾸기 전에 관련 파일의 `git log`와 `git show`로 결정 배경을 확인한다. 여러 커밋을 합칠 때는 핵심 결정과 이유를 최종 커밋 본문에 보존한다.
