import { useStudio, type StudioProps } from "./features/studio/useStudio";
import { Header } from "./features/studio/Header";
import { Sidebar } from "./features/connections/Sidebar";
import { RecordingList } from "./features/recording/RecordingList";
import { useEffect } from "react";

export default function Studio(props: StudioProps) {
  const model = useStudio(props);
  const { me, room, page, waiting, invite, show } = model;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [room.id, page, waiting]);
  useEffect(() => {
    if (!invite) return;
    function close(e: Event) {
      if (
        e.target instanceof Element &&
        !e.target.closest(".contacts,.connect,.request-icon")
      )
        show(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") show(false);
    }
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [invite, show]);
  return (
    <>
      <Header model={model} />
      <main className={me.teacher ? "studio classroom" : "studio"}>
        <Sidebar model={model} />
        <RecordingList model={model} key={room.id + String(waiting) + page} />
      </main>
    </>
  );
}
