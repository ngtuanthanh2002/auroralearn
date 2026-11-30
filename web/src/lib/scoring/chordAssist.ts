import type { Hand } from "@/lib/song/types";
import type { NoteGroup } from "./waitMode";

/**
 * HỢP ÂM MỘT CHẠM cho tay trái ở chế độ Chờ nốt (khách hỏi 2026-09-29: "tay trái là hợp âm thì có cách nào dễ đàn hơn").
 * Người mới nhấn MỘT nốt bất kỳ trong phần tay trái của nhóm đang chờ thì các nốt tay trái còn lại của nhóm đó tự kêu.
 * Tay phải không được giúp: giai điệu vẫn phải tự chơi từng nốt.
 *
 * Gọi TRƯỚC `WaitModeController.noteOn` (sau đó nhóm có thể đã chuyển sang nhóm kế).
 * @returns các nốt tay trái còn lại cần tự phát; rỗng nếu nốt vừa nhấn không phải nốt tay trái đang chờ.
 */
export function leftChordAssist(
  group: NoteGroup | null,
  pending: readonly number[],
  midi: number,
  handOf: (noteId: string) => Hand | null | undefined,
): number[] {
  if (!group) return [];
  const waiting = new Set(pending);
  const pressed = group.notes.find((n) => n.midi === midi && waiting.has(n.midi));
  if (!pressed || handOf(pressed.id) !== "left") return [];
  return group.notes.filter((n) => n.midi !== midi && waiting.has(n.midi) && handOf(n.id) === "left").map((n) => n.midi);
}
