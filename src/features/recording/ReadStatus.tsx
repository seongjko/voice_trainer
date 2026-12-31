import { Clock3, CheckCheck } from "lucide-react";
import type { Post } from "../../types/studio";
import type { StudioModel } from "../studio/useStudio";
export const practiceDate = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

export function ReadStatus({
  post,
  studio,
  detail = false,
}: {
  post: Post;
  studio: StudioModel;
  detail?: boolean;
}) {
  const { me, home, room, viewers, name } = studio;
  const pair = studio.rooms.find((r) => r.id === post.room);
  const recipients =
    post.author !== me.id
      ? [me.id]
      : post.room === me.id
        ? home
          ? viewers(post).map((link) => link.tutor)
          : [room.tutor]
        : pair
          ? [me.teacher ? pair.pupil : pair.tutor]
          : [];
  const count = recipients.filter((id) => post.readers.includes(id)).length;
  if (detail && recipients.length > 1)
    return (
      <>
        {recipients.map((id) => (
          <span key={id}>
            {name(id)}
            <Badge seen={post.readers.includes(id)} />
          </span>
        ))}
      </>
    );
  if (recipients.length > 1)
    return (
      <span className={count ? "read-status read" : "read-status unread"}>
        {count}/{recipients.length} 확인
      </span>
    );
  return <Badge seen={count > 0} />;
}
function Badge({ seen }: { seen: boolean }) {
  return (
    <span className={"read-status " + (seen ? "read" : "unread")}>
      {seen ? <CheckCheck /> : <Clock3 />}
      {seen ? "확인" : "미확인"}
    </span>
  );
}
