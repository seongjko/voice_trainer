import { useState } from "react";
import { KeyRound, Copy } from "lucide-react";
import { recoveryCode } from "../../api";

export default function Recovery({ initial }: { initial: string }) {
  const [open, show] = useState(!!initial),
    [code, set] = useState(initial),
    [status, tell] = useState(""),
    [busy, wait] = useState(false);
  async function issue() {
    if (
      !confirm("새 코드를 발급하면 이전 코드는 사용할 수 없습니다. 발급할까요?")
    )
      return;
    wait(true);
    tell("");
    try {
      set(await recoveryCode());
    } catch {
      tell("발급하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button
        aria-label="복구 코드"
        title="복구 코드"
        onClick={() => show(!open)}
      >
        <KeyRound />
      </button>
      {open && (
        <section className="backup" aria-label="계정 복구">
          <h3>비밀번호 복구 코드</h3>
          <p>
            이메일 인증 없이 가입한 계정입니다. 비밀번호를 잊었을 때 사용할
            일회용 코드를 안전한 곳에 따로 보관하세요. 다른 사람과 공유하지
            마세요.
          </p>
          {code ? (
            <>
              <code>{code}</code>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(code);
                    tell("복사했습니다.");
                  } catch {
                    tell("코드를 길게 눌러 복사해 주세요.");
                  }
                }}
              >
                <Copy />
                코드 복사
              </button>
            </>
          ) : (
            <button disabled={busy} onClick={issue}>
              새 복구 코드 발급
            </button>
          )}
          <small role="status">{status}</small>
          <button
            className="link"
            disabled={busy}
            onClick={() => {
              show(false);
              set("");
              tell("");
            }}
          >
            {code ? "닫기 (다시 표시되지 않음)" : "닫기"}
          </button>
        </section>
      )}
    </>
  );
}
