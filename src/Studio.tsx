import { useStudio, type StudioProps } from "./features/studio/useStudio";
import { Header } from "./features/studio/Header";
import { Connections } from "./features/connections/Connections";
import { Sidebar } from "./features/connections/Sidebar";
import { NoPupils } from "./features/teacher/TeacherClassroom";
import { RecordingList } from "./features/recording/RecordingList";
import { RecordingDetail } from "./features/recording/RecordingDetail";

export default function Studio(props: StudioProps) {
  const model = useStudio(props);
  const { me, room, rooms, roots } = model;
  return (
    <>
      <Header model={model} />
      <main>
        <Connections model={model} />
        {me.teacher && !rooms.length ? (
          <NoPupils model={model} />
        ) : (
          <div
            className={me.teacher ? "grid classroom" : "grid"}
            key={me.teacher ? "class" : room.id}
          >
            <Sidebar model={model} />
            <RecordingList model={model} />
            {(!me.teacher || roots.length > 0) && (
              <RecordingDetail model={model} />
            )}
          </div>
        )}
      </main>
    </>
  );
}
