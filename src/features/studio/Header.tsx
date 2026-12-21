import { NotificationSettings } from "./NotificationSettings";
import { Connections } from "../connections/Connections";
import type { StudioModel } from "../studio/useStudio";
import { UserRound, ArrowLeftRight, GraduationCap, LogOut } from "lucide-react";
import { Logo } from "../../Logo";
import { operatorProfile, db } from "../../api";
import { ADMIN_ALIAS } from "../../config";
import Recovery from "../auth/Recovery";
export function Header({ model }: { model: StudioModel }) {
  const { me, initialCode, edit, busy, wait, run, onMode } = model;
  return (
    <header>
      <Logo />
      <Connections model={model} />
      <div className="account">
        {me.canSwitch ? (
          <button
            className="identity mode-switch"
            disabled={!!edit || busy}
            aria-label={me.teacher ? "학생 모드로 전환" : "선생님 모드로 전환"}
            onClick={() => {
              wait(true);
              void run(async () => {
                onMode(await operatorProfile(!me.teacher));
              }).finally(() => wait(false));
            }}
          >
            <span className="portrait" aria-hidden="true">
              {me.teacher ? <GraduationCap /> : <UserRound />}
            </span>
            <span className="mode-name">
              <strong>{ADMIN_ALIAS}</strong>
              <small>{me.teacher ? "선생님 모드" : "학생 모드"}</small>
            </span>
            <ArrowLeftRight className="swap" />
          </button>
        ) : (
          <div className="identity">
            <span className="portrait" aria-hidden="true">
              {me.teacher ? <GraduationCap /> : <UserRound />}
            </span>
            <div>
              <strong title={me.nickname}>{me.nickname}</strong>
              <small>{me.teacher ? "선생님" : "수강생"}</small>
            </div>
          </div>
        )}
        <NotificationSettings teacher={me.teacher} disabled={busy || !!edit} />
        <Recovery initial={initialCode} />
        <button
          disabled={!!edit}
          aria-label="로그아웃"
          title="로그아웃"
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
  );
}
