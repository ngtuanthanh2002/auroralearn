import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safeNext";

describe("safeNextPath", () => {
  it("giữ đường dẫn nội bộ kèm query và hash", () => {
    expect(safeNextPath("/progress", "/x")).toBe("/progress");
    expect(safeNextPath("/billing/result?orderCode=123", "/x")).toBe("/billing/result?orderCode=123");
    expect(safeNextPath("/learn/abc#top", "/x")).toBe("/learn/abc#top");
  });

  it("chặn chuyển hướng sang tên miền khác", () => {
    for (const bad of [
      "//evil.com",
      "//evil.com/login",
      "/\\evil.com",
      "/\\/evil.com",
      "/\t/evil.com",
      "/\n/evil.com",
      "https://evil.com",
      "javascript:alert(1)",
      "evil.com",
      "",
    ]) {
      expect(safeNextPath(bad, "/progress")).toBe("/progress");
    }
  });

  it("thiếu tham số thì dùng mặc định", () => {
    expect(safeNextPath(null, "/progress")).toBe("/progress");
    expect(safeNextPath(undefined, "/progress")).toBe("/progress");
  });
});
