/** Kiểm tra và sắp xếp các trang ảnh sheet trước khi gửi đọc (khớp giới hạn của server: /songs/omr). */

export interface SheetFileInfo {
  name: string;
  type: string;
  size: number;
}

/** Lỗi của một ảnh (null nếu hợp lệ). Máy chủ còn kiểm tra lại theo chữ ký đầu file. */
export function sheetFileError(f: SheetFileInfo, allowedTypes: readonly string[], maxMb: number): string | null {
  const name = f.name || "ảnh dán";
  if (/\.(heic|heif)$/i.test(f.name) || /hei[cf]/i.test(f.type)) {
    return `${name}: ảnh HEIC của iPhone chưa đọc được. Hãy chụp màn hình ảnh đó hoặc đặt máy ảnh lưu dạng JPEG.`;
  }
  if (/\.pdf$/i.test(f.name) || f.type === "application/pdf") {
    return `${name}: chưa nhận PDF. Hãy chụp màn hình từng trang rồi dán vào đây.`;
  }
  if (!allowedTypes.includes(f.type)) return `${name}: chỉ nhận ảnh PNG, JPEG hoặc WebP.`;
  const mb = f.size / (1024 * 1024);
  if (mb > maxMb) return `${name} nặng ${mb.toFixed(1)} MB, vượt giới hạn ${maxMb} MB.`;
  return null;
}

/** Thêm ảnh mới vào cuối, tách ảnh lỗi và ảnh vượt số trang tối đa. */
export function addSheetFiles<T extends SheetFileInfo>(
  current: readonly T[],
  incoming: readonly T[],
  opts: { allowedTypes: readonly string[]; maxMb: number; maxPages: number },
): { accepted: T[]; errors: string[] } {
  const accepted: T[] = [];
  const errors: string[] = [];
  let dropped = 0;
  for (const f of incoming) {
    const err = sheetFileError(f, opts.allowedTypes, opts.maxMb);
    if (err) errors.push(err);
    else if (current.length + accepted.length >= opts.maxPages) dropped++;
    else accepted.push(f);
  }
  if (dropped) errors.push(`Tối đa ${opts.maxPages} trang mỗi lần, đã bỏ ${dropped} ảnh.`);
  return { accepted, errors };
}

/** Đổi chỗ trang i với trang kế bên (dir = -1 lên trước, +1 ra sau). Ngoài biên thì giữ nguyên. */
export function moveSheetPage<T>(list: readonly T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (i < 0 || i >= list.length || j < 0 || j >= list.length) return [...list];
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
