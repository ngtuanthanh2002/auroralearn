import { describe, expect, it } from "vitest";
import { addSheetFiles, moveSheetPage, sheetFileError } from "./sheetPages";

const TYPES = ["image/png", "image/jpeg", "image/webp"];
const MB = 1024 * 1024;
const img = (name: string, type = "image/png", size = 1 * MB) => ({ name, type, size });

describe("sheetFileError", () => {
  it("nhận PNG, JPEG, WebP trong giới hạn", () => {
    expect(sheetFileError(img("a.png"), TYPES, 15)).toBeNull();
    expect(sheetFileError(img("a.jpg", "image/jpeg"), TYPES, 15)).toBeNull();
    expect(sheetFileError(img("a.webp", "image/webp"), TYPES, 15)).toBeNull();
  });

  it("báo riêng ảnh HEIC và PDF kèm cách khắc phục", () => {
    expect(sheetFileError(img("IMG_1.HEIC", ""), TYPES, 15)).toMatch(/HEIC/);
    expect(sheetFileError(img("x", "image/heif"), TYPES, 15)).toMatch(/HEIC/);
    expect(sheetFileError(img("bai.pdf", "application/pdf"), TYPES, 15)).toMatch(/PDF/);
  });

  it("chặn file không phải ảnh và ảnh quá nặng", () => {
    expect(sheetFileError(img("a.gif", "image/gif"), TYPES, 15)).toMatch(/PNG, JPEG hoặc WebP/);
    expect(sheetFileError(img("a.png", "image/png", 16 * MB), TYPES, 15)).toMatch(/16.0 MB/);
  });

  it("ảnh dán không có tên vẫn có nhãn dễ hiểu", () => {
    expect(sheetFileError(img("", "image/gif"), TYPES, 15)).toMatch(/^ảnh dán/);
  });
});

describe("addSheetFiles", () => {
  const opts = { allowedTypes: TYPES, maxMb: 15, maxPages: 3 };

  it("giữ thứ tự, bỏ ảnh lỗi và ảnh vượt số trang", () => {
    const { accepted, errors } = addSheetFiles([img("1.png")], [img("2.png"), img("x.gif", "image/gif"), img("3.png"), img("4.png")], opts);
    expect(accepted.map((f) => f.name)).toEqual(["2.png", "3.png"]);
    expect(errors).toHaveLength(2);
    expect(errors[1]).toBe("Tối đa 3 trang mỗi lần, đã bỏ 1 ảnh.");
  });
});

describe("moveSheetPage", () => {
  it("đổi chỗ với trang kế bên và giữ nguyên khi ra ngoài biên", () => {
    expect(moveSheetPage(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveSheetPage(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
    expect(moveSheetPage(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveSheetPage(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
  });
});
