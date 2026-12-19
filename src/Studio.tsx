import { useState, useEffect } from "react";
import {
  LogOut,
  Mic,
  UserPlus,
  Trash2,
  RefreshCw,
  AudioLines,
} from "lucide-react";
import {
  db,
  rpc,
  act,
  message,
  type Post,
  type Member,
  type Room,
} from "./api";
import { Logo } from "./main";
import Editor, { Remote, clock } from "./Audio";
const date = (p: Post) =>
  new Date(p.created).toLocaleString("ko-KR", {
    dateStyle: "short",
    timeStyle: "short",
  });
export default function Studio({ me }: { me: Member }) {
  const [people, members] = useState<Member[]>([me]),
    [rooms, pairs] = useState<Room[]>([]),
    [posts, list] = useState<Post[]>([]),
    [rid, select] = useState(""),
    [pid, open] = useState(""),
    [edit, write] = useState(""),
    [error, warn] = useState(""),
    [invite, show] = useState(false),
    [code, issue] = useState(""),
    [token, input] = useState(""),
    [initial, drop] = useState<File>();
  const room = rid ? rooms.find((r) => r.id === rid) : rooms[0],
    all = posts.filter(
      (p) =>
        p.room === room?.id &&
        (!p.expires || Date.parse(p.expires) > Date.now()),
    ),
    roots = all.filter((p) => !p.parent),
    current = roots.find((p) => p.id === pid),
    thread = all.filter((p) => p.parent === pid).reverse();
  const name = (id: string) => people.find((x) => x.id === id)?.nickname;
  const peer = (r: Room) => name(me.teacher ? r.pupil : r.tutor);
  const unread = (p: Post) => !p.seen && p.author !== me.id;
  async function run(work: () => Promise<unknown>) {
    try {
      warn("");
      await work();
    } catch (e) {
      warn(message(e));
    }
  }
  async function refresh() {
    const [m, r, p] = await Promise.all([
      db.from("members").select(),
      db.from("pairs").select().order("id"),
      db.from("posts").select().order("created", { ascending: false }),
    ]);
    if (m.error || r.error || p.error) throw m.error || r.error || p.error;
    members(m.data!);
    pairs(r.data!);
    list(p.data!);
    select((old) =>
      r.data!.some((x) => x.id === old) ? old : r.data![0]?.id || "",
    );
  }
  useEffect(() => {
    const load = () => {
      if (!document.hidden) void run(refresh);
    };
    load();
    const timer = setInterval(load, 30000);
    document.addEventListener("visibilitychange", load);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);
  useEffect(() => {
    write("");
    drop(undefined);
    open("");
  }, [room?.id]);
  useEffect(() => {
    if (!current && edit === "reply") write("");
  }, [current, edit]);
  useEffect(() => {
    if (!current) return;
    const items = [current, ...thread].filter(unread);
    if (items.length)
      void run(async () => {
        await Promise.all(items.map((p) => act(p.id, "seen")));
        await refresh();
      });
  }, [posts, pid]);
  function done(id?: string) {
    write("");
    drop(undefined);
    if (id) {
      open(id);
      void run(refresh);
    }
  }
  function detail(p: Post) {
    return (
      <article key={p.id}>
        <div className="between">
          <small>
            {name(p.author)} · {date(p)}{" "}
            {p.author === me.id && (p.seen ? " · 확인" : " · 미확인")}
          </small>
          {p.author === me.id && (
            <button
              className="link"
              aria-label="삭제"
              onClick={() =>
                confirm("삭제할까요? 녹음 삭제 시 하위 피드백도 삭제됩니다.") &&
                run(async () => {
                  await act(p.id, "delete");
                  await refresh();
                })
              }
            >
              <Trash2 />
            </button>
          )}
        </div>
        {p.body && <p>{p.body}</p>}
        {p.path && (
          <>
            <Remote post={p} />
            <small>
              만료까지{" "}
              {Math.ceil((Date.parse(p.expires!) - Date.now()) / 86400000)}일 ·{" "}
              {clock(p.seconds)}
            </small>
          </>
        )}
      </article>
    );
  }
  return (
    <>
      <header>
        <Logo />
        <div className="row">
          {me.nickname} · {me.teacher ? "선생님" : "수강생"}
          <button
            aria-label="로그아웃"
            onClick={() =>
              run(async () => {
                const r = await db.auth.signOut({ scope: "local" });
                if (r.error) throw r.error;
              })
            }
          >
            <LogOut />
          </button>
        </div>
      </header>
      <main>
        <div className="between">
          <h2>내 연습실</h2>
          <button className="primary" onClick={() => show(!invite)}>
            <UserPlus />
            연결하기
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {(invite || !rooms.length) && (
          <section className="panel">
            <h3>{me.teacher ? "수강생" : "선생님"}과 연결하기</h3>
            <p>한 명이 초대 코드를 만들어 전달하고, 상대방이 입력해 주세요.</p>
            <div className="row wrap">
              <button
                onClick={() => run(async () => issue(await rpc("issue")))}
              >
                {code ? "재발급" : "코드 만들기"}
              </button>
              {code && (
                <button
                  onClick={() => run(() => navigator.clipboard.writeText(code))}
                >
                  {code} 복사
                </button>
              )}
              <input
                placeholder="받은 초대 코드"
                value={token}
                onChange={(e) => input(e.target.value)}
              />
              <button
                disabled={!token}
                onClick={() =>
                  run(async () => {
                    await rpc("connect_peer", { token });
                    input("");
                    show(false);
                    await refresh();
                  })
                }
              >
                연결
              </button>
            </div>
          </section>
        )}
        {room && (
          <div className="grid" key={room.id}>
            <aside className="panel">
              <h3>{me.teacher ? "수강생" : "선생님"} 목록</h3>
              {rooms.map((r) => (
                <button
                  className={r === room ? "active" : ""}
                  key={r.id}
                  onClick={() => {
                    if (edit && !confirm("작성 중인 내용을 취소할까요?"))
                      return;
                    done();
                    select(r.id);
                    open("");
                  }}
                >
                  {peer(r)}{" "}
                  {posts.some((p) => p.room === r.id && unread(p)) && "●"}
                </button>
              ))}
              <button
                className="link"
                onClick={() =>
                  confirm(
                    "연결을 해제하면 두 사람의 공유 기록이 모두 삭제됩니다. 계속할까요?",
                  ) &&
                  run(async () => {
                    const r = await db.from("pairs").delete().eq("id", room.id);
                    if (r.error) throw r.error;
                    done();
                    await refresh();
                  })
                }
              >
                연결 해제
              </button>
            </aside>
            <section
              className="panel"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (!edit) {
                  drop(e.dataTransfer.files[0]);
                  write("new");
                }
              }}
            >
              <div className="between">
                <h3>
                  {peer(room)} · 녹음 {roots.length}
                </h3>
                <button
                  aria-label="새로고침"
                  className="link"
                  onClick={() => run(refresh)}
                >
                  <RefreshCw />
                </button>
              </div>
              <button
                className="primary full"
                disabled={!!edit}
                onClick={() => {
                  write("new");
                  setTimeout(() =>
                    document
                      .getElementById("detail")
                      ?.scrollIntoView({ block: "nearest" }),
                  );
                }}
              >
                <Mic />
                녹음 / 파일 업로드
              </button>
              {!roots.length && <p>첫 녹음을 공유해 보세요.</p>}
              {roots.map((p) => {
                const replies = all.filter((x) => x.parent === p.id);
                return (
                  <button
                    disabled={!!edit}
                    className={"item " + (p === current ? "active" : "")}
                    key={p.id}
                    onClick={() => {
                      open(p.id);
                      setTimeout(() =>
                        document
                          .getElementById("detail")
                          ?.scrollIntoView({ block: "nearest" }),
                      );
                    }}
                  >
                    <b>
                      {[p, ...replies].some(unread) && "● "}
                      {p.title}
                    </b>
                    <small>
                      {name(p.author)} · {date(p)} · {clock(p.seconds)}
                    </small>
                    <small>
                      피드백 {replies.length} · {p.seen ? "확인" : "미확인"} ·{" "}
                      {Math.ceil(
                        (Date.parse(p.expires!) - Date.now()) / 86400000,
                      )}
                      일 남음
                    </small>
                  </button>
                );
              })}
            </section>
            <section className="panel" id="detail">
              {edit === "new" ? (
                <Editor initial={initial} room={room.id} done={done} />
              ) : current ? (
                <>
                  <h3>{current.title}</h3>
                  {detail(current)}
                  <h3>피드백 {thread.length}</h3>
                  {thread.map(detail)}
                  {edit ? (
                    <Editor room={room.id} reply={current.id} done={done} />
                  ) : (
                    <button onClick={() => write("reply")}>피드백 작성</button>
                  )}
                </>
              ) : (
                <div className="empty">
                  <AudioLines />
                  <p>
                    녹음을 선택하면 여기에서
                    <br />
                    재생하고 피드백을 남길 수 있어요.
                  </p>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </>
  );
}
