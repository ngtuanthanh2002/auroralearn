import { describe, expect, it } from "vitest";
import { isFooterLinkActive } from "./FooterNav";

describe("isFooterLinkActive", () => {
  it("sáng đúng trang đang mở, kể cả trang con", () => {
    expect(isFooterLinkActive("/co-ban", "", "/co-ban")).toBe(true);
    expect(isFooterLinkActive("/teach/abc", "", "/teach")).toBe(true);
    expect(isFooterLinkActive("/co-ban", "", "/play")).toBe(false);
    expect(isFooterLinkActive(null, "", "/co-ban")).toBe(false);
  });

  it("đăng nhập và tạo tài khoản là hai liên kết cùng đường dẫn, chỉ một cái sáng", () => {
    expect(isFooterLinkActive("/login", "", "/login")).toBe(true);
    expect(isFooterLinkActive("/login", "", "/login?tab=register")).toBe(false);
    expect(isFooterLinkActive("/login", "?tab=register", "/login?tab=register")).toBe(true);
    expect(isFooterLinkActive("/login", "?tab=register", "/login")).toBe(false);
  });
});
