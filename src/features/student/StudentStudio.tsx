import type { StudioModel } from "../studio/useStudio";

export function PersonalRoom({ model }: { model: StudioModel }) {
  const { me, edit, home, selectRoom, unreadRooms } = model;
  return (
    <>
      {" "}
      <button
        disabled={!!edit}
        className={home ? "active" : ""}
        onClick={() => selectRoom("")}
      >
        내 녹음 {unreadRooms.has(me.id) ? "●" : ""}
      </button>
    </>
  );
}
export function StudentStudio({ model }: { model: StudioModel }) {
  const { edit, room, rooms, peer, selectRoom, unreadRooms } = model;
  return (
    <>
      {rooms.map((r) => (
        <button
          key={r.id}
          disabled={!!edit}
          aria-label={peer(r)}
          className={r.id === room.id ? "active" : ""}
          onClick={() => selectRoom(r.id)}
        >
          {peer(r)} {unreadRooms.has(r.id) ? "●" : ""}{" "}
        </button>
      ))}
    </>
  );
}
