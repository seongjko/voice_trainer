# 검증 방법

## 로컬과 CI

Node 24와 Chromium을 권장한다. 루트에 README의 공개 환경변수 두 개를 설정한다. 실제 서비스에 연결하지 않는 검사에서는 CI의 가짜 값도 사용할 수 있다.

```sh
npm ci
npm run check
npm run build
npm test
```

npm test가 dist를 127.0.0.1의 4175 포트에 임시로 제공하고 종료한다. 로컬 Chromium 경로가 /usr/bin/chromium과 다르면 CHROME을 설정한다. CI에서는 Playwright 브라우저를 설치한다. 테스트는 320~1440px 로그인과 녹음 화면, 관리자 전환, 연결 수락, 질문과 피드백, 페이지 이동, 선생님별 확인 표시, 모의 마이크와 WAV 재생을 검사한다. GitHub Actions에서는 운영 자격 증명을 사용하지 않는다.

## DB와 통합 테스트

격리된 시험 환경에서 아래 검사를 수행한다. 관리자 권한이 필요한 검사는 CI에 포함하지 않는다.

- tests/studio-page.sql은 임시 회원으로 RLS, 수락 이전 녹음, 복수 선생님, 개인 메모, 페이지 이동, 원본 삭제, 예약 한도와 복구 재시도를 검증한 뒤 롤백한다.
- tests/self-connection.sql은 이미 준비된 운영자의 활성 세션이 필요하다. 권한 없는 전환과 상대방 글 삭제를 거부하는지 확인하고 롤백한다.
- 공개 환경변수와 TEST_SERVICE_KEY를 셸에만 주입하고 python tests/live.py를 실행한다. 임시 Auth 사용자 세 명으로 연결, 비공개 기본값, 명시적 공유, 제3자 차단, 만료와 해제를 검사한다. RUN_UI=1과 APP_URL을 지정하면 브라우저 녹음과 업로드, 게시판 공유, 선생님의 음성 답글과 학생 재생도 확인한다. 정리 중 오류가 나면 해당 실행에서 생성한 임시 계정만 확인한다.
- 같은 환경에서 APP_URL을 지정하고 node tests/recovery.mjs로 즉시 가입, 비밀번호 복구, 재로그인과 코드 재사용 거부를 확인한다.
- 실제 모바일 기기에서는 iOS Safari, Android Chrome 각각 마이크 거부와 재허용, 녹음 중단, 파일 선택, 재생, 다운로드, 홈 화면 설치를 확인한다. Chromium 화면 크기 테스트만으로 기기 코덱 호환성을 보장할 수 없다.

## 웹 푸시 검사

- 모의 빌드에서 VITE_WEB_PUSH_PUBLIC_KEY=fixture를 사용하면 tests/notifications.mjs가 모의 PushManager로 허용, 해제, 설치 전 안내, 알림 링크를 검사한다. CAPTURE_GUIDE=1로 해당 테스트를 실행하면 public/guide에 모바일 화면을 다시 캡처한다. 운영 빌드에는 실제 공개 키를 사용한다.
- 격리된 빈 시험 DB에서 tests/studio-page.sql과 tests/push-queue.sql을 실행한다. 후자는 대기열 선점과 재시도, 삭제 및 구독 만료를 검사한다.
- deno test --allow-env tests/send-push.ts로 임시 키와 모의 fetch를 사용해 발송 요청을 검사한다. 외부 알림은 보내지 않는다.
- 실기기에서는 안드로이드 Chrome과 iOS 16.4 이상 홈 화면 앱의 시험 계정으로 각각 알림을 켠 뒤 앱을 닫는다. 별도 시험 기기에서 개인 녹음 저장, 게시판 공유, 질문과 채점을 시도한다. 공유 전 무알림, 수신 대상, 잠금 화면 문구, 탭 시 게시판 및 해당 녹음 열기, 구독 해제 후 무알림을 확인한다.

수신 일정은 tests/push-queue.sql에서 기본 시간 경계와 이전 날짜 제한 무시, 주말 선택 및 다른 계정의 수정 차단을 확인한다. tests/send-push.ts는 공휴일 정보 서버가 응답하지 않을 때 대체공휴일 제외, 종료 직전 TTL 및 마감 후 미발송을 확인한다. tests/notifications.mjs는 Chrome 149 및 150, Safari 16.3 및 18과 26의 안내, 복구 코드 재발급, 요일과 시간 변경, 저장 후 재조회, 잘못된 범위 차단을 확인한다.
