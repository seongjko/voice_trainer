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
const recovery = location.hash.includes("type=recovery");
function App() {
  const [user, set] = useState<Member | null>(),
    [reset, recover] = useState(recovery),
    [problem, fail] = useState("");
  useEffect(() => {
    const { data } = db.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") recover(true);
      if (!s) {
        set(null);
        return;
      }
      const { id, user_metadata: m } = s.user;
      setTimeout(async () => {
        try {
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
    <Studio key={user.id} me={user} />
  ) : user === undefined ? (
    <main>연습실을 열고 있어요…</main>
  ) : (
    <Auth />
  );
}
function Auth({ reset = false, done }: { reset?: boolean; done?: () => void }) {
  const [mode, change] = useState(reset ? "새 비밀번호 설정" : "로그인"),
    [show, eye] = useState(false),
    [letters, setLetters] = useState(false),
    [teacher, role] = useState(false),
    [busy, wait] = useState(false),
    [info, tell] = useState("");
  const join = mode === "회원가입",
    forgot = mode === "비밀번호 찾기",
    login = mode === "로그인";
  function go(m: string) {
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
              email = String(f.get("email")).trim(),
              password = String(f.get("password"));
            wait(true);
            tell("");
            try {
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
                          emailRedirectTo: location.origin,
                          data: {
                            teacher,
                            nickname: String(f.get("name")).trim(),
                          },
                        },
                      })
                    : await db.auth.signInWithPassword({ email, password });
              if (res.error) throw res.error;
              if (reset) done?.();
              else if (forgot || join) {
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
                ? "연습실에서 사용할 정보를 입력해 주세요."
                : forgot
                  ? "재설정 링크를 받을 이메일을 입력해 주세요."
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
              이메일
              <div className="field">
                <Mail />
                <input
                  type="email"
                  autoComplete="email"
                  placeholder="name@example.com"
                  name="email"
                  required
                />
              </div>
            </label>
          )}
          {!forgot && (
            <label>
              비밀번호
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
            {busy ? "처리 중…" : forgot ? "재설정 링크 보내기" : mode}
            <ArrowRight />
          </button>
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
