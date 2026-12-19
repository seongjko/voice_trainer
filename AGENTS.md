# Vocalog 개발 지침

보컬 선생님과 수강생이 녹음, 파일, 텍스트와 음성 피드백을 주고받는 한국어 모바일·데스크톱 PWA다. 초기 사용자의 조작 수와 운영 비용을 줄인다.

- React, strict TypeScript, Vite를 사용한다. 화면은 src, Supabase SQL은 supabase/migrations, 서버 함수는 supabase/functions에 둔다. npm run check와 npm run build를 실행하고 UI를 변경하면 tests/ui.mjs를 실행한다.
- Supabase Auth UUID로 사용자를 식별한다. 일반 계정은 최초 가입 시 역할을 고정한다. studio_operator에 등록된 단일 UUID만 operator_profile RPC로 세션의 활성 회원을 전환한다. 녹음 및 연결 권한에는 practice_actor()를 사용하며 인증과 복구에는 auth.uid()를 사용한다. 개인 연습실은 회원 UUID로, 두 사람의 피드백은 연결 UUID로 구분한다. 수강생이 요청하고 선생님이 수락한 이후의 연습만 자동 공유한다. 연결 해제 시 개인 녹음은 유지한다. 새 API는 역할, 연결, 소유자, 만료 조건을 서버에서 검증한다.
- Private Storage에만 업로드한다. 파일 읽기는 사용자 JWT로 RLS를 통과한 경로만 Edge Function에서 허용한다. 브라우저에 관리자 키를 제공하거나 장기 서명 URL을 발행하지 않는다.
- 모든 음성은 Storage 생성 시각부터 최대 14일이다. 만료 시 즉시 읽기를 차단하고 Cron이 Storage API로 삭제한다. 실패한 항목은 다음 실행에서 재시도한다. Storage 테이블을 직접 수정하지 않는다.
- 기존 배포의 마이그레이션을 덮어쓰지 않는다. 사용자 데이터 삭제, 요금제 변경 및 유료 리소스 생성에는 사전 승인이 필요하다. 비밀 값은 커밋하거나 로그에 출력하지 않는다.
