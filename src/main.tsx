import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { loadPage, db, operatorProfile, message } from "./api";
import type { Member, StudioPage } from "./types/studio";
import Auth from "./features/auth/AuthForm";
import { ADMIN_EMAIL as adminLogin } from "./config";
import Studio from "./Studio";
import "./style.css";
const recovery = location.hash.includes("type=recovery");
function App() {
  const [initialPage, seed] = useState<StudioPage>();
  const [code, saveCode] = useState("");
  const [user, set] = useState<Member | null>(),
    [reset, recover] = useState(recovery),
    [problem, fail] = useState("");
  useEffect(() => {
    let activeId = "";
    const { data } = db.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") recover(true);
      if (!s) {
        activeId = "";
        seed(undefined);
        saveCode("");
        set(null);
        return;
      }
      const { id, user_metadata: m } = s.user;
      if (activeId === id) return;
      activeId = id;
      setTimeout(async () => {
        try {
          if (s.user.email === adminLogin) {
            const active = await operatorProfile();
            if ((await db.auth.getSession()).data.session?.user.id === id)
              set(active);
            return;
          }
          const first = await loadPage(id, 0, false);
          if (activeId !== id) return;
          const member = first.members.find((person) => person.id === id);
          const profile = member ?? {
            id,
            nickname: m.nickname || "회원",
            teacher: m.teacher === true,
          };
          if (!member) {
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
          if ((await db.auth.getSession()).data.session?.user.id === id) {
            seed(member ? first : undefined);
            set(profile);
          }
        } catch (e) {
          if (activeId === id) fail(message(e));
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
      initialPage={initialPage?.actor === user.id ? initialPage : undefined}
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
if (import.meta.env.PROD) navigator.serviceWorker?.register("/sw.js?audio=1");
