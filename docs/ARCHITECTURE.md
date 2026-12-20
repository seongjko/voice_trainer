# 코드 탐색 안내

작업할 기능을 기준으로 아래 파일부터 읽는다. UI는 한국어로 유지한다.

| 변경하려는 동작 | 시작점 | 함께 확인할 파일 |
| --- | --- | --- |
| 가입, 복구, 세션 | src/main.tsx, features/auth | api.ts, recover-practice |
| 모드 전환, 화면 배치 | src/Studio.tsx, features/studio/Header.tsx | useStudio.ts, operator_profile |
| 역할별 명단과 연결 | features/student, features/teacher | features/connections |
| 목록, 상세, 확인 여부 | features/recording/RecordingList.tsx, RecordingDetail.tsx, ReadStatus.tsx | services/studioPage.ts, board_page |
| 녹음, 파일, 재생 | features/recording/Editor.tsx, useRecorder.ts, Player.tsx | analysis.ts, services/audio.ts |
| 화면 스타일 | src/style.css | src/styles 아래 기능별 파일과 import 순서 |

상대 경로는 src 기준이다. DB는 supabase/migrations, 서버 함수는 supabase/functions에 있다. 테스트용 운영자와 일반 회원이 같은 컴포넌트와 쿼리를 사용한다.

## 상태와 요청

1. Auth 세션을 받아 회원을 결정한다. 일반 회원은 최초 한 번 members를 만들고 운영자는 서버에서 세션별 프로필을 읽는다. 활성 회원이 바뀌면 Studio를 새로 마운트한다.
2. useStudio는 방, 페이지, 상세 선택, 편집 상태를 소유한다. 화면이 보이는 동안 30초 간격과 복귀 시점에 목록을 갱신한다. 방이나 페이지 전환 시 이전 녹음을 비우고 늦게 도착한 응답은 버린다.
3. board_page는 현재 방에서 게시 시각 기준 최신 녹음 20건과 관련 답글을 함께 반환한다. 선생님의 기본 화면은 연결된 게시판 전체를 모아 보여주고 waiting으로 미답변 게시글을 필터링한다. 답글을 보낼 대상은 해당 녹음의 게시판 UUID로 정한다. 선생님 전체 목록은 연결 패널을 열었을 때만 요청한다. parseStudioPage에서 응답을 검증한다. 상세를 열면 아직 읽지 않은 항목만 묶어 mark_read에 전달한다.
4. Editor는 파일을 검증하고 useRecorder는 마이크 트랙, 타이머, 오디오 컨텍스트를 정리한다. 파형과 길이는 같은 Blob당 한 번 계산한다. publish_audio는 분석한 100개의 파형 높이를 함께 저장한다. 원격 파일은 재생이나 다운로드 요청이 있을 때만 받는다. 파형이 없는 이전 글은 재생 요청 한 건으로 전체 파일이 도착하면 파형을 계산한다.
5. 저장된 음성은 브라우저의 audio 요소가 임시 경로로 요청한다. public/sw.js는 요청한 탭에서 매번 인증 헤더를 받아 vocal-audio로 Range를 전달한다. Edge Function은 요청마다 RLS를 확인하고 Storage의 상태와 구간 헤더, 응답 스트림을 전달한다. 새 서비스 워커가 아직 활성화되지 않았거나 다운로드를 선택하면 기존 방식으로 파일 전체를 받는다. 배포 시 vocal-audio를 먼저 업데이트한다.

## 변경 규칙

- 표시용 상수는 src/config.ts에서 조정한다. 권한과 용량은 DB에서 강제한다. 페이지 크기, 버킷, 만료 값이 서로 맞는지 확인한다.
- 새 게시물 유형은 DB enum, classify_post, 목록 및 상세, SQL과 브라우저 테스트를 함께 변경한다. 자동 제목 여부는 automatic_title을 사용한다.
- RPC 결과나 회원 컬럼을 바꾸면 DB 타입을 다시 생성하고 JSON 응답 검사와 tests/fixture.mjs를 맞춘다. 구버전 탭이 남아 있으므로 호환되는 스키마를 먼저 배포한다.

## 브라우저 캐시

- Vercel은 파일명에 해시가 붙은 /assets/ 파일에 1년간 immutable을 적용한다. HTML과 서비스 워커는 장기 캐시에서 제외한다.
- 일반 회원의 첫 board_page 응답에서 본인 프로필과 목록을 함께 읽는다. 읽음 처리가 성공하면 열린 목록을 로컬에서 갱신한다.
- useStudio는 같은 프로필에서 최근 6개 목록의 표시용 정보를 메모리에 보관한다. 서버 조회 후 30초 안에 이동하면 먼저 표시하고 서버에서 다시 조회한다. 확인 전에는 상세 열기를 막는다. 제목, 본문, 오디오 경로와 파일은 목록 캐시에서 제외한다. 로그아웃과 역할 전환 시 컴포넌트와 함께 캐시를 폐기한다.

## 잘된 연습과 음정

- 잘된 연습은 board_page에서 페이지를 나누기 전에 본인이 별표를 표시한 녹음을 고른다. 게시판에 직접 올린 녹음도 포함하며 답글은 원래 게시판으로 보낸다. 별표는 공유 범위와 보관 기간에 영향을 주지 않는다.
- 음정을 선택하면 recording_pitch를 먼저 조회한다. 결과가 없을 때만 브라우저가 원본을 디코딩하고 워커가 YIN 방식으로 추정한 음높이를 저장한다. 목록에서는 분석 배열을 받지 않는다. 가로선과 그래프에 같은 음높이 축을 사용하고 반음은 ♯으로 표시한다. 재생은 기존 스트리밍을 사용한다. 긴 녹음은 최대 1,800개 구간을 표본으로 사용하므로 짧은 음이 빠질 수 있다. 음역은 해당 파일에 대한 추정치다.

## 재생 지연 측정

- 새 웹앱보다 먼저 vocal-audio를 배포한다. 기존 앱의 id 쿼리도 계속 지원한다. 새 앱은 동일한 URL에 X-Recording-Id를 보내므로 브라우저가 CORS 사전 요청 결과를 최대 600초 동안 재사용할 수 있다. 원음은 계속 private, no-store이며 각 GET에서 권한을 확인한다.
- X-Region으로 함수 실행 위치를 DB 및 Storage와 같은 지역에 지정한다. 다른 프로젝트를 연결할 때 VITE_SUPABASE_REGION을 해당 리전으로 설정한다. 현재 기본값은 eu-west-1이다.
- 응답의 Server-Timing에서 permission은 권한 조회 완료까지, storage는 이후 Storage 응답 헤더 수신까지의 밀리초다. 전체 재생 시작 시간에는 브라우저와 서버 간 통신, 음성 버퍼링과 디코딩도 포함된다.
- 음정 탭은 저장 결과 조회, 최초 파일 수신, 실제 분석을 구분한다. 같은 녹음에서 파형 탭으로 전환해도 시작한 분석은 끝까지 진행하고, 플레이어가 사라지면 진행 중인 조회와 워커를 정리한다.
