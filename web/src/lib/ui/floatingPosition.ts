/**
 * Vị trí của nút nổi (linh vật trợ lý) do người dùng kéo tới. Khách yêu cầu 2026-11-22: "con chat AI này anh cho hắn di
 * chuyển được trong web được ko, tại cái dòng chữ nó vướng".
 *
 * Lưu theo khoảng cách tới mép PHẢI và mép DƯỚI (px) chứ không lưu toạ độ tuyệt đối, để đổi cỡ cửa sổ hay xoay điện
 * thoại thì nút vẫn bám góc gần nhất thay vì rơi ra ngoài màn hình. Mọi giá trị đều được kẹp lại trong khung nhìn
 * mỗi lần dùng, nên vị trí lưu từ màn hình to mở trên màn hình nhỏ vẫn thấy được nút.
 */
export interface Offset {
  /** Khoảng cách từ mép phải của nút tới mép phải khung nhìn (px). */
  right: number;
  /** Khoảng cách từ mép dưới của nút tới mép dưới khung nhìn (px). */
  bottom: number;
}

/** Lề tối thiểu giữa nút và mép khung nhìn (px). */
export const EDGE = 8;
/** Quãng đường con trỏ phải đi (px) để coi là kéo chứ không phải bấm. */
export const DRAG_THRESHOLD = 6;

export function clampOffset(o: Offset, size: number, vw: number, vh: number): Offset {
  const maxRight = Math.max(EDGE, vw - size - EDGE);
  const maxBottom = Math.max(EDGE, vh - size - EDGE);
  return {
    right: Math.min(maxRight, Math.max(EDGE, Math.round(o.right))),
    bottom: Math.min(maxBottom, Math.max(EDGE, Math.round(o.bottom))),
  };
}

/**
 * Kéo: con trỏ dịch sang phải (dx > 0) thì khoảng cách tới mép phải GIẢM; dịch xuống dưới (dy > 0) thì khoảng cách tới
 * mép dưới GIẢM.
 */
export function dragOffset(start: Offset, dx: number, dy: number, size: number, vw: number, vh: number): Offset {
  return clampOffset({ right: start.right - dx, bottom: start.bottom - dy }, size, vw, vh);
}

/** Lời nhắc đứng bên nào của nút: nút ở nửa trái màn hình thì lời nhắc sang phải cho khỏi tràn mép. */
export function bubbleSide(o: Offset, size: number, vw: number): "left" | "right" {
  const centerFromRight = o.right + size / 2;
  return centerFromRight > vw / 2 ? "right" : "left";
}

/**
 * Khung chat (rộng panelW, cao panelH) đặt ngay trên nút nếu còn chỗ, mép phải thẳng với nút nhưng không tràn ra
 * ngoài khung nhìn. Không đủ chỗ phía trên thì đặt DƯỚI nút (nút kéo lên cao); dưới cũng không đủ thì hạ xuống sao
 * cho khung nằm trọn trong màn hình, chấp nhận che nút (vẫn đóng được bằng nút X hoặc Escape).
 */
export function panelPlacement(
  o: Offset,
  size: number,
  vw: number,
  vh: number,
  panelW: number,
  panelH: number,
  gap = 8,
): Offset {
  const right = Math.min(Math.max(EDGE, o.right), Math.max(EDGE, vw - panelW - EDGE));
  const maxBottom = Math.max(EDGE, vh - panelH - EDGE);
  const above = o.bottom + size + gap;
  if (above <= maxBottom) return { right, bottom: above };
  const below = o.bottom - panelH - gap;
  if (below >= EDGE) return { right, bottom: below };
  return { right, bottom: maxBottom };
}

export function parseOffset(raw: string | null | undefined): Offset | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as unknown;
    if (
      typeof v === "object" &&
      v !== null &&
      typeof (v as Offset).right === "number" &&
      typeof (v as Offset).bottom === "number" &&
      Number.isFinite((v as Offset).right) &&
      Number.isFinite((v as Offset).bottom)
    ) {
      return { right: (v as Offset).right, bottom: (v as Offset).bottom };
    }
  } catch {
    /* chuỗi hỏng */
  }
  return null;
}
