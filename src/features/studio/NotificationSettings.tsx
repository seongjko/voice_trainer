import Recovery from "../auth/Recovery";
import { installGuide } from "./installGuide";
import { PushSchedule } from "./PushSchedule";
import { useEffect, useState } from "react";
import {
  Bell,
  Settings,
  X,
  Share,
  EllipsisVertical,
  KeyRound,
  LogOut,
  ChevronRight,
} from "lucide-react";
import { Dialog } from "../recording/Dialog";
import { db } from "../../api";

const { ios, embedded, chrome, safari, major, unsupported } = installGuide(
  navigator.userAgent,
  navigator.platform,
  navigator.maxTouchPoints,
);
const installed =
  matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone;
const key = import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY as string | undefined;

function blocker() {
  if (unsupported)
    return "웹 푸시를 받으려면 iOS 16.4 이상으로 업데이트해 주세요.";
  if (embedded)
    return ios
      ? "Safari에서 열고 홈 화면에 추가해 주세요."
      : "Chrome에서 다시 열어 주세요.";
  if (ios && !installed)
    return "홈 화면에 추가한 뒤 Vocalog 아이콘으로 열어 주세요.";
  if (
    !isSecureContext ||
    !("Notification" in window) ||
    !("PushManager" in window) ||
    !("serviceWorker" in navigator)
  )
    return "이 브라우저에서는 웹 푸시를 지원하지 않아요. 아래 안내를 확인해 주세요.";
  if (Notification.permission === "denied")
    return ios
      ? "아이폰 설정 → 알림 → Vocalog에서 알림을 허용한 뒤 다시 열어 주세요."
      : "브라우저의 사이트 설정에서 알림을 허용한 뒤 다시 열어 주세요.";
  if (!key) return "서버 알림 설정을 준비 중이에요.";
  return "";
}
async function manager() {
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) throw Error();
  return registration.pushManager;
}
async function sync(
  operation: "status" | "enable" | "remove",
  sub: PushSubscription | null,
) {
  const { data, error } = await db.rpc("push_device", {
    operation,
    address: sub?.endpoint ?? "",
    credentials: sub?.toJSON().keys ?? {},
  });
  if (error) throw error;
  return data;
}
function Guide() {
  const [apple, choose] = useState(ios);
  return (
    <section className="push-guide">
      <h3>알림 설정 방법</h3>
      <div className="platforms" role="group" aria-label="기기 선택">
        <button aria-pressed={!apple} onClick={() => choose(false)}>
          안드로이드
        </button>
        <button aria-pressed={apple} onClick={() => choose(true)}>
          iOS
        </button>
      </div>
      <ol>
        {apple ? (
          <>
            <li>
              {unsupported
                ? "먼저 iOS를 16.4 이상으로 업데이트하세요. "
                : "iOS 16.4 이상에서 "}
              <b>{safari ? "Safari " + safari : "Safari"}</b>로 Vocalog를
              열어요.{" "}
              {ios &&
                !safari &&
                !installed &&
                "지금 사용 중인 브라우저에서 공유 메뉴가 보이지 않으면 주소를 복사해 Safari로 이동하세요."}
            </li>
            <li>
              {(!major || major >= 26) &&
                "도구 막대에 공유 버튼이 없으면 더 보기(…)를 누르세요. "}
              <Share /> 공유 → <b>홈 화면에 추가</b>를 선택하세요.{" "}
              {(!major || major >= 26) && "‘웹 앱으로 열기’가 보이면 켜고 "}
              <b>추가</b>를 누르세요.
            </li>
            <li>
              홈 화면의 <b>Vocalog</b> 아이콘을 눌러 로그인하세요.
            </li>
          </>
        ) : (
          <>
            <li>
              <b>{chrome ? "Chrome " + chrome : "Chrome"}</b>에서 Vocalog를 열고
              로그인하세요. 설치 없이도 알림을 받을 수 있어요.
            </li>
            <li>
              설치하려면 <EllipsisVertical /> 더보기 →{" "}
              {chrome && chrome < 150 ? (
                <>
                  <b>홈 화면에 추가</b> → 앱 설치를 누르세요. ‘앱 설치’가 바로
                  보이면 선택하세요.
                </>
              ) : (
                <>
                  <b>설치 및 바로가기 만들기</b> → 설치를 누르세요. 메뉴 이름이
                  다르면 ‘홈 화면에 추가’ → ‘앱 설치’를 선택하세요.
                </>
              )}
            </li>
          </>
        )}
        <li>
          오른쪽 위 <Settings /> <b>설정</b>을 누르세요.
          <img
            src="/guide/settings.png"
            alt="Vocalog 상단 오른쪽에 표시된 톱니바퀴 설정 버튼"
          />
        </li>
        <li>
          <b>알림 받기</b>를 누르고 기기의 요청에서 <b>허용</b>을 선택하세요.
          <img
            src={apple ? "/guide/ios.png" : "/guide/android.png"}
            alt={
              (apple ? "iOS 홈 화면 웹 앱" : "안드로이드 Chrome") +
              "의 Vocalog 알림 받기 버튼 예시"
            }
          />
        </li>
      </ol>
      <small>
        {apple
          ? "알림이 안 오면 설정 → 알림 → Vocalog와 집중 모드를 확인하세요."
          : "알림이 안 오면 Chrome의 사이트 설정 → 알림과 휴대폰 설정 → 앱 → Chrome → 알림을 확인하세요."}
      </small>
    </section>
  );
}
function Panel({
  close,
  teacher,
  recover,
}: {
  close: () => void;
  teacher: boolean;
  recover: () => void;
}) {
  const [busy, wait] = useState(true),
    [on, set] = useState<boolean | null>(null),
    [error, warn] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  async function logout() {
    setLeaving(true);
    setLogoutFailed(false);
    try {
      const result = await db.auth.signOut({ scope: "local" });
      if (result.error) throw result.error;
    } catch {
      setLogoutFailed(true);
      setLeaving(false);
    }
  }
  const blocked = blocker();
  async function check() {
    wait(true);
    warn("");
    try {
      if (blocked || Notification.permission !== "granted") {
        set(false);
        return;
      }
      const sub = await (await manager()).getSubscription();
      set(sub ? await sync("status", sub) : false);
    } catch {
      set(null);
      warn("알림 상태를 확인하지 못했어요. 다시 시도해 주세요.");
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void check();
  }, []);
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState("");
  async function testPush() {
    setTesting(true);
    setNotice("");
    warn("");
    try {
      const sub = await (await manager()).getSubscription();
      if (!sub || Notification.permission !== "granted") {
        set(false);
        warn("알림을 다시 켜 주세요.");
        return;
      }
      const response = await db.functions.invoke("send-push?test=1", {
        body: { endpoint: sub.endpoint, keys: sub.toJSON().keys },
      });
      if (response.error) {
        if (response.error.context?.status === 410) {
          await sub.unsubscribe();
          set(false);
          warn("구독이 만료됐어요. 알림을 다시 켜 주세요.");
          return;
        }
        throw response.error;
      }
      setNotice(
        "테스트 알림을 보냈어요. 도착하지 않으면 기기의 알림 권한과 집중 모드를 확인해 주세요.",
      );
    } catch {
      warn("테스트 알림을 보내지 못했어요. 30초 후 다시 시도해 주세요.");
    } finally {
      setTesting(false);
    }
  }
  async function toggle() {
    setNotice("");
    wait(true);
    warn("");
    try {
      if (
        !on &&
        Notification.permission !== "granted" &&
        (await Notification.requestPermission()) !== "granted"
      ) {
        warn("기기에서 알림을 허용해야 받을 수 있어요.");
        return;
      }
      const push = await manager();
      let sub = await push.getSubscription();
      if (on) {
        await sync("remove", sub);
        set(false);
        await sub?.unsubscribe();
      } else {
        if (!sub)
          sub = await push.subscribe({
            userVisibleOnly: true,
            applicationServerKey: key!,
          });
        set(await sync("enable", sub));
      }
    } catch {
      set(null);
      warn(
        "알림 설정을 저장하지 못했어요. 인터넷 연결과 알림 권한을 확인하고 다시 시도해 주세요.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog label="설정" close={close}>
      <div className="push-settings">
        <div className="between">
          <h2>설정</h2>
          <button className="icon" aria-label="설정 닫기" onClick={close}>
            <X />
          </button>
        </div>
        <section className="push-card">
          <h3>
            <Bell />
            알림 설정
          </h3>
          <p>
            {teacher
              ? "새 연습이 공유되거나 학생이 질문을 남기면 알려 드려요."
              : "선생님이 피드백을 남기면 알려 드려요."}
          </p>
          <small>
            {ios ? "iOS · 홈 화면 앱" : "이 기기"} ·{" "}
            {blocked
              ? "알림 사용 불가"
              : busy
                ? on === null
                  ? "알림 확인 중…"
                  : "알림 변경 중…"
                : on === null
                  ? "알림 상태 확인 필요"
                  : on
                    ? "알림 켜짐"
                    : "알림 꺼짐"}
          </small>
          {blocked ? (
            <p role="status">{blocked}</p>
          ) : (
            <button
              type="button"
              className={on ? "push-disable" : "primary"}
              disabled={busy || testing}
              onClick={on === null ? check : toggle}
            >
              {busy
                ? on === null
                  ? "확인 중…"
                  : "저장 중…"
                : on === null
                  ? "다시 확인"
                  : on
                    ? "알림 끄기"
                    : "알림 받기"}
            </button>
          )}
          {on && !blocked && (
            <button
              type="button"
              className="primary"
              disabled={busy || testing}
              onClick={testPush}
            >
              {testing ? "보내는 중…" : "테스트 알림 보내기"}
            </button>
          )}
          {notice && <p role="status">{notice}</p>}
          {error && <p role="alert">{error}</p>}
        </section>
        <PushSchedule />
        <button className="account-action" onClick={recover}>
          <KeyRound />
          비밀번호 복구 코드
          <ChevronRight />
        </button>
        <button className="account-action" disabled={leaving} onClick={logout}>
          <LogOut />
          {leaving ? "로그아웃 중…" : "로그아웃"}
        </button>
        {logoutFailed && (
          <p role="alert">로그아웃하지 못했어요. 다시 시도해 주세요.</p>
        )}
        <Guide />
      </div>
    </Dialog>
  );
}
export function NotificationSettings({
  initial,
  teacher,
  disabled,
}: {
  teacher: boolean;
  disabled: boolean;
  initial: string;
}) {
  const [page, show] = useState<"closed" | "settings" | "recovery">(
    initial ? "recovery" : "closed",
  );
  const [code, clear] = useState(initial);
  return (
    <>
      <button
        title="설정"
        aria-label="설정"
        disabled={disabled}
        onClick={() => show("settings")}
      >
        <Settings />
      </button>
      {page === "settings" && (
        <Panel
          teacher={teacher}
          close={() => show("closed")}
          recover={() => show("recovery")}
        />
      )}
      {page === "recovery" && (
        <Recovery
          initial={code}
          close={() => {
            show(code ? "closed" : "settings");
            clear("");
          }}
        />
      )}
    </>
  );
}
