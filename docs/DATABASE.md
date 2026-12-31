# 데이터와 권한

| 데이터 | 접근 기준 |
| --- | --- |
| members | 로그인 UUID와 고정된 역할. 수강생에게 공개되는 선생님 이름, 연결 상대, 요청 당사자는 RLS로 구분한다. |
| studio_operator, teacher_sessions | 전용 계정과 로그인 불가 선생님 프로필을 매핑한다. 세션별 선택은 operator_profile로만 변경한다. |
| requests, pairs | 수강생이 요청한다. 해당 선생님의 수락으로 연결 UUID와 accepted_at이 생성된다. |
| posts | room이 회원 UUID이면 개인 연습실이고 연결 UUID이면 두 사람 전용이다. parent는 원본 녹음 UUID다. |
| board_shares | 개인 녹음 UUID와 연결 UUID를 묶는다. 양쪽 중 하나가 삭제되면 참조도 사라진다. |
| recording_timbre | 음정 표본마다 비교 불가(0), 일반 표본(1), 음색 변화 지점(2)를 저장한다. 음정 결과와 접근 권한 및 삭제 시점이 같다. |
| recording_pitch | 녹음별 분석 결과 한 건을 저장한다. MIDI 음번호의 100배인 정수 배열이며 0은 무성 구간이다. 원본을 볼 수 있는 사용자만 조회와 최초 저장이 가능하며 원본 삭제 시 함께 지운다. |
| recording_stars | 수강생이 본인의 유효한 녹음에 표시한 별표다. 작성자만 읽고 변경하며 원본 삭제 시 함께 지운다. |
| post_reads | 게시물과 읽은 회원이 복합 기본 키다. 본인 기록 및 자기 게시물에 대한 기록만 조회한다. |
| daily_uploads | 작성자별 UTC 일자와 음성 업로드 예약 횟수를 원자적으로 갱신한다. |
| practice_recovery | 인증 계정별 코드 지문과 예약 종료 시각만 보관한다. |

## 공유와 삭제

새 개인 녹음은 비공개다. share_recording에서 소유자, 유효한 연결과 만료 여부를 확인하고 board_shares에 참조만 추가한다. 기존에 실제 공유된 녹음은 boards 마이그레이션에서 현재 연결로 이관한다. 녹음에 함께 저장한 설명도 공유된다. private_note는 본인 전용이다. question과 feedback은 연결별로 분리한다. 분류는 DB가 결정한다. 새 화면은 수신자별 읽음 기록을 사용한다. 과거 seen 값은 상대가 확실한 1대1 방만 시각 미상으로 이관했다. 개인 녹음을 누가 확인했는지 알 수 없는 경우 새로 열기 전까지 미확인으로 표시한다.

음성은 create_recording 또는 compose에서 경로를 예약하고 Storage에 업로드한 뒤 publish_audio에서 파형과 함께 게시한다. 보관 만료는 실제 Storage 생성 시각부터 14일이다. 미완료 예약은 한 시간 뒤 만료된다. 삭제, 만료, 연결 해제 시 RLS가 접근을 차단한다. 원본에 딸린 답글과 파일도 정리 대상이다. 매분 vocal-cleanup이 공식 API로 파일을 지우고 제거가 확인된 행부터 정리한다. 실패 시 다음 실행에서 재시도한다.

## 변경 순서

이미 적용된 SQL은 수정하거나 반복 실행하지 않는다. 배포 순서는 post_contract, studio_page, recovery_lease, recover-practice 함수, access_guards, boards, recording_stars, recording_pitch, recording_timbre, pitch_marks다. 새 웹앱보다 먼저 해당 마이그레이션을 적용한다. 기존 board_page 호출은 starred_only 기본값 false로 호환된다. access_guards에서 이전 코드 소비 함수의 서비스 역할 실행 권한을 회수한다. Management API로 적용한 이력과 CLI의 마이그레이션 이력은 다를 수 있다.

Supabase CLI를 인증한 뒤 스키마를 변경할 때 아래처럼 공개 스키마의 타입을 다시 생성한다. 생성에 성공한 경우에만 교체한다.

```sh
supabase gen types typescript --project-id "$PROJECT_REF" --schema public > /tmp/vocalog-types.ts &&
  cp /tmp/vocalog-types.ts src/types/database.ts
npm run check
```

텍스트 답글에서 ext와 duration은 null이 가능하다. 생성기가 추론하지 못하는 부분만 src/api.ts에서 보완한다.


## 음정 표시

mark_pitch는 기존 compose와 classify_post의 공유 및 역할 검사를 사용한다. posts.start_ms, end_ms는 원본 시작 기준 밀리초이며 같은 값이면 한 지점이다. 선생님의 feedback만 rating과 선택 태그를 기록한다. responds_to는 같은 녹음과 게시판, 같은 구간의 학생 질문을 가리킨다. 원본별 recording_pitch 배열과 시간으로 연결하며 별도 원음 복제나 학습용 전송은 하지 않는다.

## 웹 푸시 배포

1. 최초 1회 web-push의 generateVAPIDKeys()로 키 쌍을 생성해 안전하게 보관한다. 재배포 시 같은 키를 사용한다. 비밀 키를 콘솔, 소스, VITE 변수에 넣지 않는다.
2. Supabase Edge Function에 WEB_PUSH_PUBLIC_KEY, WEB_PUSH_PRIVATE_KEY, WEB_PUSH_SUBJECT를 설정한다. subject는 서비스의 외부 HTTPS 주소를 쓴다. Vault의 vocal_url은 프로젝트 URL이다. 20270101000000_push_dispatch 적용 후 Vault의 vocal_push_dispatch 값을 발송 함수의 WEB_PUSH_DISPATCH 비밀에 등록한다. 이 값은 예약 발송에만 사용한다.
3. pitch_marks 이후 20261230000000_web_push.sql을 적용하고 send-push 함수를 배포한다. verify_jwt 설정과 별도로 함수가 서버 전용 인증값을 검사한다. Vercel의 VITE_WEB_PUSH_PUBLIC_KEY에 위 공개 키를 지정하고 웹앱을 빌드한다.
4. vocal_push.devices는 세션에 연결되고 세션 삭제 시 함께 삭제된다. vocal_push.jobs는 알림을 받을 기기가 있을 때만 생성한다. 매분 vocal-web-push 작업이 대기 건이 있을 때만 서버 함수를 호출한다. 한 번에 30건, 2분 간격 최대 4회 시도한다. 수신 대기 중에는 시도 횟수를 소모하지 않는다. 삭제, 만료, 공유 해제 등으로 열 수 없는 항목은 정리한다. 404 및 410 응답은 해당 구독을 삭제한다.

## 수신 일정

20261230000000_web_push 다음에 20261231000000_push_schedule을 적용하고 send-push와 웹앱을 함께 갱신한다. public.push_schedules는 practice_actor()별 한 행이다. 모든 구독 기기에 같은 일정을 적용한다. weekdays는 월요일 1부터 일요일 7까지이며 starts와 ends는 한국 시간 자정 기준 분이다. 종료 시각 00:00은 해당 날짜가 끝나는 시각인 1440으로 저장한다. 20270102000000_weekly_push 적용 후 매주 반복한다. 구버전 호환을 위해 날짜 열은 남겨 두며 발송 판정에서는 무시한다.

20270104000000_defer_push를 적용한 뒤 send-push와 웹앱을 순서대로 갱신한다. 별도 설정이 없으면 월~금 09:00 이상 18:00 미만이다. 매분 ready_jobs와 claim_push가 현재 한국 시간과 최신 수신 설정을 확인한다. 월요일 23시에 공유하면 화요일 09시부터 처리한다. 공휴일이거나 발송 전에 시간이 끝나면 finish_push의 deferred로 선점을 풀고 다음 날부터 다시 확인한다. 푸시 공급자 보관 시간은 남은 시간과 15분 중 짧은 쪽이다.

대한민국 공휴일과 대체공휴일은 우주항공청 월력요항 기반 [holidays-kr](https://github.com/hyunbinseo/holidays-kr) 연도별 JSON을 사용한다. 사용자의 정보는 보내지 않는다. 전송 서버 인스턴스별로 한 시간 캐시하며 조회 실패 시 기존 캐시 또는 2026~2027년 내장 자료를 쓴다. 해당 연도 자료가 전혀 없으면 푸시를 보류하고 대기열 재시도 규칙을 따른다. 임시공휴일은 원본에 반영된 뒤 갱신된다.

## 월간 연습 현황

practice_month는 한국 시간 기준 이번 달의 게시된 녹음과 만료 집계를 합산한다. 학생은 본인 녹음 전체를, 선생님은 현재 연결된 게시판에 직접 게시되거나 공유된 녹음만 조회한다. 만료 정리 시 archive_practice가 practice_stats.expired에 학생별 및 연결별 날짜와 횟수만 누적한다. 만료 전 직접 삭제한 녹음은 누적하지 않는다. 연결 해제 시 해당 게시판의 집계는 함께 삭제된다. 도입 전에 정리된 녹음은 소급 집계할 수 없다.

### 알림 진단

설정에서 알림을 켠 뒤 테스트 알림 보내기를 누르면 수신 시간과 무관하게 현재 기기로 한 건을 보낸다. 30초 이내 반복 요청은 거절한다. 앱의 성공 안내는 푸시 제공자의 요청 접수를 뜻한다. 기기 표시 여부는 알림 센터와 집중 모드 설정을 확인한다.

운영에서는 아래 읽기 전용 쿼리의 $1에 확인할 회원 UUID를 바인딩한다. 구독 주소, 키, 녹음 내용은 조회하지 않는다.

```sql
select coalesce(s.weekdays,'{1,2,3,4,5}') as weekdays,
       coalesce(s.starts,540) as start_minute, coalesce(s.ends,1080) as end_minute,
       d.id is not null as registered, d.tested_at, j.id as job, j.created, j.due,
       j.attempts, r.id is not null as ready
from public.members m left join public.push_schedules s on s.owner=m.id
left join vocal_push.devices d on d.owner=m.id
left join vocal_push.jobs j on j.device=d.id
left join vocal_push.ready_jobs r on r.id=j.id
where m.id=$1;
```

cron.job_run_details에서 vocal-web-push 실행을 확인하고 같은 시각의 send-push 로그를 대조한다. 함수 HTTP 204만으로 기기 수신 여부를 판단할 수 없다. push delivery에는 작업 UUID와 제공자 응답 코드, push test에는 응답 코드만 남는다. 400은 주소 검증 실패, 503은 전송 예외도 포함한다. 처리된 작업은 큐에서 사라진다.
