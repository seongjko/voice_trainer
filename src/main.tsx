import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import { db, message, type Member } from "./api";
import Studio from "./Studio";
import "./style.css";
export function Logo() {
  return (
    <strong className="logo">
      <img width="36" src="/icon.svg" />
      Vocalog
    </strong>
  );
}
const adminLogin = "admin@vocalog.invalid";
const recovery = location.hash.includes("type=recovery");
function App() {
  const [code, saveCode] = useState("");
  const [user, set] = useState<Member | null>(),
    [reset, recover] = useState(recovery),
    [problem, fail] = useState("");
  useEffect(() => {
    const { data } = db.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") recover(true);
      if (!s) {
        saveCode("");
        set(null);
        return;
      }
      const { id, user_metadata: m } = s.user;
      setTimeout(async () => {
        try {
          if (s.user.email === adminLogin) {
            const { data: active, error } = await db.rpc("operator_profile");
            if (error || !active)
              throw error ?? Error("프로필을 불러올 수 없습니다.");
            if ((await db.auth.getSession()).data.session?.user.id === id)
              set(active);
            return;
          }
          const r = await db
            .from("members")
            .select()
            .eq("id", id)
            .maybeSingle();
          if (r.error) throw r.error;
          const profile = r.data ?? {
            id,
            nickname: m.nickname || "회원",
            teacher: m.teacher === true,
          };
          if (!r.data) {
            const { error } = await db.from("members").insert(profile);
            if (error && error.code !== "23505") throw error;
            if (!error) {
              const issued = await db.rpc("new_recovery_code");
              if (
                issued.data &&
                (await db.auth.getSession()).data.session?.user.id === id
              )
                saveCode(issued.data);
            }
          }
          if ((await db.auth.getSession()).data.session?.user.id === id)
            set(profile);
        } catch (e) {
          fail(message(e));
        }
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  if (problem)
    return (
      <main>
        {problem}
        <button onClick={() => location.reload()}>다시 시도</button>
      </main>
    );
  return reset ? (
    <Auth reset done={() => recover(false)} />
  ) : user ? (
    <Studio
      key={user.id + String(user.teacher)}
      me={user}
      onMode={set}
      initialCode={code}
    />
  ) : user === undefined ? (
    <main>연습실을 열고 있어요…</main>
  ) : (
    <Auth />
  );
}
function Auth({ reset = false, done }: { reset?: boolean; done?: () => void }) {
  const [mode, change] = useState(reset ? "새 비밀번호 설정" : "로그인"),
    [show, eye] = useState(false),
    [mail, setMail] = useState(false),
    [letters, setLetters] = useState(false),
    [teacher, role] = useState(false),
    [busy, wait] = useState(false),
    [info, tell] = useState("");
  const join = mode === "회원가입",
    forgot = mode === "비밀번호 찾기",
    login = mode === "로그인";
  function go(m: string) {
    setMail(false);
    setLetters(false);
    eye(false);
    change(m);
    tell("");
  }
  return (
    <div className="auth">
      <section className="cover">
        <Logo />
        <div className="headline">
          <small>VOCAL TRAINING STUDIO</small>
          <h1>
            오늘의 목소리를
            <br />
            기록하세요<span>.</span>
          </h1>
          <p>녹음부터 공유, 피드백까지 한 곳에서.</p>
        </div>
        <img className="mic" src="/studio.svg" />
      </section>
      <section className="entry">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget),
              identifier = String(f.get("email")).trim(),
              email = !join && identifier === "admin" ? adminLogin : identifier,
              password = String(f.get("password"));
            wait(true);
            tell("");
            try {
              if (forgot && !mail) {
                const recoveryCode = String(f.get("code"))
                  .replace(/[-\s]/g, "")
                  .toLowerCase();
                const result = await db.functions.invoke("recover-practice", {
                  body: { email, code: recoveryCode, password },
                });
                if (result.error || !result.data?.ok) {
                  tell(
                    result.error?.context?.status === 400
                      ? "이메일과 복구 코드를 확인해 주세요. 이미 사용한 코드는 다시 쓸 수 없어요."
                      : "복구 요청을 완료하지 못했습니다. 새 비밀번호로 로그인을 확인해 주세요.",
                  );
                  return;
                }
                go("로그인");
                tell(
                  "비밀번호가 변경됐습니다. 로그인 후 열쇠 버튼에서 새 복구 코드를 발급하세요.",
                );
                return;
              }
              const res = reset
                ? await db.auth.updateUser({ password })
                : forgot
                  ? await db.auth.resetPasswordForEmail(email, {
                      redirectTo: location.origin,
                    })
                  : join
                    ? await db.auth.signUp({
                        email,
                        password,
                        options: {
                          data: {
                            teacher,
                            nickname: String(f.get("name")).trim(),
                          },
                        },
                      })
                    : await db.auth.signInWithPassword({ email, password });
              if (res.error) throw res.error;
              if (reset) done?.();
              else if (join) {
                if (!(await db.auth.getSession()).data.session)
                  tell(
                    "가입을 완료하지 못했습니다. 로그인 또는 계정 복구를 시도하세요.",
                  );
              } else if (forgot) {
                go("로그인");
                tell("이메일로 전송된 링크를 확인해 주세요.");
              }
            } catch (e) {
              tell(message(e));
            } finally {
              wait(false);
            }
          }}
        >
          <Logo />
          <h2>{mode}</h2>
          <p>
            {login
              ? "보컬 연습실에 오신 것을 환영합니다."
              : join
                ? "이메일을 아이디로 사용합니다. 인증 없이 바로 가입돼요."
                : forgot
                  ? mail
                    ? "메일 발송이 가능한 팀 계정만 이용할 수 있어요."
                    : "가입 이메일과 일회용 복구 코드로 비밀번호를 변경하세요."
                  : "새로운 비밀번호를 입력해 주세요."}
          </p>
          {join && (
            <>
              <div className="row">
                {["수강생", "선생님"].map((s, i) => (
                  <button
                    type="button"
                    key={s}
                    className={teacher === !!i ? "primary" : ""}
                    onClick={() => role(!!i)}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <label>
                {teacher ? "이름 (선생님 목록에 표시됩니다)" : "이름"}
                <input name="name" pattern=".*\S.*" required maxLength={40} />
              </label>
            </>
          )}
          {!reset && (
            <label>
              {join ? "이메일" : "이메일 또는 아이디"}
              <div className="field">
                <Mail />
                <input
                  type={join ? "email" : "text"}
                  autoCapitalize="none"
                  spellCheck={false}
                  autoComplete="username"
                  placeholder="name@example.com"
                  name="email"
                  required
                />
              </div>
            </label>
          )}
          {forgot && !mail && (
            <label>
              복구 코드
              <input
                name="code"
                autoComplete="off"
                required
                placeholder="보관한 일회용 코드"
              />
            </label>
          )}
          {(!forgot || !mail) && (
            <label>
              {forgot || reset ? "새 비밀번호" : "비밀번호"}
              <div className="field">
                <LockKeyhole />
                <input
                  key={mode}
                  name="password"
                  inputMode={login && letters ? "text" : "numeric"}
                  pattern={login ? undefined : "[0-9]{6}"}
                  maxLength={login ? undefined : 6}
                  title={login ? undefined : "숫자 6자리를 입력하세요"}
                  type={show ? "text" : "password"}
                  autoComplete={login ? "current-password" : "new-password"}
                  minLength={6}
                  placeholder={
                    login ? "비밀번호를 입력하세요" : "숫자 6자리를 입력하세요"
                  }
                  required
                />
                <button
                  type="button"
                  aria-label="비밀번호 표시 전환"
                  onClick={() => eye(!show)}
                >
                  {show ? <EyeOff /> : <Eye />}
                </button>
              </div>
            </label>
          )}
          {login && (
            <div className="between wrap">
              <button
                type="button"
                className="link keyboard"
                onClick={(e) => {
                  const field =
                    e.currentTarget.form?.querySelector<HTMLInputElement>(
                      "[name=password]",
                    );
                  setLetters(!letters);
                  if (field) {
                    field.inputMode = letters ? "numeric" : "text";
                    field.focus();
                  }
                }}
              >
                {letters ? "숫자 키패드" : "문자 키보드"}
              </button>
              <button
                className="link forgot"
                type="button"
                onClick={() => go("비밀번호 찾기")}
              >
                비밀번호를 잊으셨나요?
              </button>
            </div>
          )}
          {info && <p role="alert">{info}</p>}
          <button disabled={busy} className="primary full">
            {busy
              ? "처리 중…"
              : forgot
                ? mail
                  ? "재설정 링크 보내기"
                  : "비밀번호 변경"
                : mode}
            <ArrowRight />
          </button>
          {forgot && (
            <button
              type="button"
              className="link"
              onClick={() => {
                setMail(!mail);
                tell("");
              }}
            >
              {mail ? "복구 코드로 변경" : "팀 계정 이메일로 복구"}
            </button>
          )}
          {!reset && (
            <footer>
              {login
                ? "아직 계정이 없으신가요?"
                : join
                  ? "이미 계정이 있으신가요?"
                  : ""}{" "}
              <button
                type="button"
                className="link"
                onClick={() => go(login ? "회원가입" : "로그인")}
              >
                {login ? "회원가입" : "로그인"}
              </button>
            </footer>
          )}
        </form>
      </section>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD) navigator.serviceWorker?.register("/sw.js");
