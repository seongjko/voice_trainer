import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { db, operatorProfile, message } from "./api";
import type { Member } from "./types/studio";
import Auth from "./features/auth/AuthForm";
import { ADMIN_EMAIL as adminLogin } from "./config";
import Studio from "./Studio";
import "./style.css";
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
            const active = await operatorProfile();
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
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD) navigator.serviceWorker?.register("/sw.js");
