# Vocalog · 보컬 연습실

가입할 때 이메일은 인증하지 않은 로그인 ID로 사용한다. 주소 소유자나 선생님의 신원이 확인됐다는 의미는 아니다. 이름과 역할을 선택하고 숫자 6자리 비밀번호로 가입하면 바로 로그인된다. 최초 가입 화면에 표시되는 일회용 복구 코드를 비밀번호 관리자에 저장한다. 로그인 후 상단 열쇠 버튼에서 코드를 다시 발급하면 이전 코드는 무효가 된다. **비밀번호를 잊으셨나요?** 에서 이메일, 복구 코드와 새 비밀번호를 입력한다. 복구를 마친 뒤 새 코드를 발급한다. 코드와 로그인 세션이 모두 없고 메일도 받을 수 없으면 자동 복구할 수 없다.

수강생은 로그인하면 **내 녹음**에서 바로 녹음하거나 파일을 저장할 수 있다. 개인 메모는 본인에게만 보인다. 녹음 제목과 저장할 때 쓴 메모는 녹음과 같은 범위로 공유한다.

1. 수강생은 **선생님 연결**에서 등록된 선생님의 이름을 선택하고 **연결하기**를 누른다. 수락 전에는 요청을 취소할 수 있다.
2. 선생님은 **내 강의실** 오른쪽 위의 사람 추가 아이콘에서 요청을 수락하거나 거절한다. 빨간 숫자는 대기 중인 요청 수다. 수강생 이름을 선택하면 연습별 피드백 상태를 확인하고 글이나 음성으로 피드백을 작성할 수 있다. 요청과 결과는 앱 안에서 확인하며 화면을 다시 열거나 새로고침하면 갱신된다. 열린 화면에서는 30초마다 갱신한다.
3. 수락 시점부터 수강생이 내 녹음에 새로 저장한 연습이 해당 선생님에게 보인다. 여러 선생님과 연결하면 각 선생님의 수락 시점이 따로 적용된다. 상대 이름을 눌러 두 사람 사이에서만 보이는 피드백과 파일을 주고받는다.
4. 상대 이름을 선택하고 **연결 해제**를 누르면 열람 권한이 사라지고 해당 연결의 피드백과 직접 공유한 파일이 정리된다. 개인 연습실에 저장한 원본은 14일 보관 정책에 따라 유지된다.

## 개발

Node 22.12 이상과 npm을 사용한다. 프로젝트 루트의 .env.local에 기존 프로젝트의 공개 값 두 개만 넣는다.

```dotenv
VITE_SUPABASE_URL=https://PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

```sh
npm ci
npm run dev
npm run check
npm run build
```

마이크는 localhost 또는 HTTPS에서 작동한다. iOS Safari의 공유 메뉴 또는 Android Chrome의 설치 메뉴에서 홈 화면에 추가한다. 공유와 재생에는 인터넷 연결이 필요하다. 브라우저가 디코딩 가능한 MP3, WAV, M4A, MP4, OGG, WebM을 50MB까지 지원한다. 녹음은 지원되는 MP4, WebM, OGG 순으로 시도한다. 마이크 보정 해제는 기기에 따라 무시될 수 있다. 긴 파일은 메모리 사용량이 크다.

## Supabase 배포

현재 프로젝트에 SQL을 Management API로 직접 적용했다. 적용된 파일은 다시 실행하지 않는다. CLI 이력을 사용하려면 연결 대상을 확인하고 실제 스키마와 대조한 다음 이미 적용된 버전만 supabase migration repair --status applied 로 기록한다.

1. 빈 환경 복원 시 Vault에 vocal_url(끝 슬래시 없는 Supabase URL), vocal_service(서버 전용 service_role JWT)를 등록한다. 키 회전 시 Vault도 갱신한다. pg_cron, pg_net, Vault가 필요하다.
2. supabase/migrations의 SQL을 파일명 순서대로 적용한다. 기존 환경에서는 새 버전만 적용한다. 최종 정책은 클라이언트의 Storage 직접 읽기를 전부 차단한다.
3. supabase functions deploy vocal-audio --project-ref PROJECT_REF 로 배포한다. config.toml에서 게이트웨이의 레거시 JWT 검사를 끈다. 함수가 사용자 Authorization을 PostgREST에 전달해 RLS로 검증하고 반환된 UUID 경로만 서버 키로 읽는다. 응답을 캐시하지 않는다.
4. Authentication → URL Configuration에서 Site URL을 실제 운영 도메인으로 설정한다. Redirect URLs에는 승인된 Preview 원점과 개발 주소(예: http://localhost:5173/)만 등록한다. Email 제공자의 Confirm email을 끈다. 기본 메일 발송은 팀 주소만 허용하므로 일반 가입과 복구에 사용하지 않는다. 기존 팀 계정은 메일 재설정이 가능하다.
   supabase functions deploy recover-practice --project-ref PROJECT_REF 로 복구 함수를 배포한다. 함수는 로그인 없이 호출되며 일회용 복구 코드와 이메일로 DB에서 사용자 ID를 결정한다. 복구 코드는 해시로만 보관하고 비밀번호 변경 요청 직전에 소모한다. 관리자 키와 복구 정보를 로그에 남기지 않는다.
5. Cron의 vocal-cleanup은 매분 만료, 삭제, 연결 해제, 미완료 업로드(1시간)를 정리한다. 루트 녹음이 사라지면 피드백도 정리된다. API가 성공해 객체가 사라진 뒤 DB 행을 지운다. 실패 시 다음 실행에서 재시도한다. cron.job_run_details 및 net._http_response에서 상태 코드와 오류를 점검한다. 이미 다운로드된 사본은 회수할 수 없다.

## Vercel

GitHub의 seongjko/voice_trainer 저장소와 연결된 seongjko_voice_trainer 프로젝트를 사용한다. Preview와 Production에 두 공개 환경변수를 각각 설정한다. Vite 빌드 결과는 dist에 생성된다. 브랜치를 push해 Preview를 확인하고 검토 후 main에 병합한다. Preview 보호가 켜져 있으면 Vercel 로그인이 필요하다. 운영 환경변수를 커밋하지 않는다.

## 테스트

개발 서버 실행 후 Chromium이 설치된 환경에서 npm test를 실행한다. CHROME으로 실행 파일 경로, APP_URL로 테스트 URL을 지정할 수 있다. 390, 768, 1440px에서 인증 양식과 가로 넘침을 검사한다.

실제 API 테스트는 격리된 시험 프로젝트에서만 실행한다. 위 공개 환경변수와 TEST_SERVICE_KEY를 셸 환경에 안전하게 주입한 뒤 python tests/live.py를 실행한다. 임시 사용자 세 명을 생성하고 이메일 발송 없이 가입 토큰 검증, 로그인, 개인 녹음, 연결 요청·수락과 해제, 업로드, 피드백, 타인 차단, 만료를 확인한다. RUN_UI=1을 함께 설정하면 로컬 개발 서버에서 Chromium 가상 마이크 테스트도 수행한다. 테스트가 만든 계정과 행만 정리하며 남은 객체는 Cron이 제거한다. 실제 이메일 수신, iPhone Safari 및 Android Chrome의 권한 거부, 통화 중단, 재생은 실기기로 점검한다.

APP_URL과 위 테스트 환경변수를 설정하고 node tests/recovery.mjs를 실행하면 임시 계정으로 즉시 가입, 복구, 재로그인과 코드 재사용 차단을 검증한다.

## 화면 점검 계정

로그인 화면에서 소문자 admin을 입력하면 전용 Supabase Auth 계정으로 로그인한다. 권한은 studio_operator에 별도로 등록된 단 하나의 Auth UUID로 확인한다. 닉네임이나 사용자 메타데이터는 권한을 부여하지 않는다. 운영 환경을 복원할 때는 관리자가 생성한 전용 계정의 UUID를 확인하고 studio_operator.account에 등록한다. 비밀번호는 저장소에 넣지 않는다.

프로필을 한 번 누르면 비밀번호 재입력 없이 학생과 선생님 사이를 전환한다. 녹음이나 작성 중에는 전환할 수 없다. 선택은 로그인 세션별로 기록되어 새로고침해도 유지되며 새 로그인은 학생으로 시작한다. 학생과 선생님은 별도 UUID를 사용한다. 개인 메모, 읽음 상태, 삭제 권한은 각 작성자를 기준으로 처리한다.

어드민 학생 모드에서 **선생님 연결 → 어드민 선생님 → 연결하기**를 선택한다. 프로필을 눌러 선생님 모드로 바꾸고 **연결 요청 → 어드민 학생 → 수락**을 누른다. 이미 연결되어 있다면 학생 모드에서 연습을 저장하고 선생님 모드에서 피드백을 남기면 된다. 기존 연결과 수락 날짜를 유지하며 과거에 같은 ID로 쓴 기록의 작성자는 소급 변경하지 않는다.

복원할 때는 operator_profiles 마이그레이션 전에 관리자가 Auth에서 별도의 암호 없는 로그인 차단 사용자를 만들고 app_metadata.vocalog_operator_teacher를 true로 설정한다. 이 프로필은 studio_operator.instructor로만 사용한다. 빈 DB에 마이그레이션부터 적용한 경우에는 두 members 행과 studio_operator의 account, instructor를 직접 매핑한다. teacher_sessions에서 세션이 삭제되면 기본 학생으로 돌아간다.

APP_URL과 MODE_TEST_PIN을 안전하게 주입한 후 node tests/modes.mjs로 실제 로그인과 전환, 새로고침을 확인한다. tests/self-connection.mjs는 브라우저에서 모의 데이터로 양방향 피드백을 검사하고 tests/self-connection.sql은 활성 어드민 세션이 있는 환경에서 DB 권한을 트랜잭션 안에서 검사한 뒤 롤백한다.
