import { describe, expect, it } from "vitest";
import { bubbleSide, clampOffset, dragOffset, EDGE, panelPlacement, parseOffset } from "./floatingPosition";

describe("floatingPosition", () => {
  it("kẹp vị trí trong khung nhìn, kể cả khi vị trí lưu từ màn hình to", () => {
    expect(clampOffset({ right: 1200, bottom: 900 }, 64, 390, 844)).toEqual({ right: 390 - 64 - EDGE, bottom: 844 - 64 - EDGE });
    expect(clampOffset({ right: -50, bottom: -50 }, 64, 390, 844)).toEqual({ right: EDGE, bottom: EDGE });
  });

  it("kéo sang phải thì khoảng cách tới mép phải giảm, kéo xuống thì khoảng cách tới mép dưới giảm", () => {
    const start = { right: 100, bottom: 100 };
    expect(dragOffset(start, 30, 40, 64, 1440, 900)).toEqual({ right: 70, bottom: 60 });
    expect(dragOffset(start, -30, -40, 64, 1440, 900)).toEqual({ right: 130, bottom: 140 });
  });

  it("nút ở nửa trái màn hình thì lời nhắc sang phải", () => {
    expect(bubbleSide({ right: 24, bottom: 24 }, 64, 1440)).toBe("left");
    expect(bubbleSide({ right: 1300, bottom: 24 }, 64, 1440)).toBe("right");
  });

  it("khung chat đứng trên nút và không tràn mép", () => {
    // Nút ở góc phải dưới mặc định: khung ngay trên nút, mép phải thẳng nút.
    expect(panelPlacement({ right: 24, bottom: 24 }, 72, 1440, 900, 384, 544)).toEqual({ right: 24, bottom: 24 + 72 + 8 });
    // Nút kéo sang trái: mép phải của khung bị kẹp để khung không ra ngoài màn hình bên trái.
    expect(panelPlacement({ right: 1300, bottom: 24 }, 72, 1440, 900, 384, 544).right).toBe(1440 - 384 - EDGE);
    // Nút kéo lên cao: khung đặt DƯỚI nút để không che nút.
    expect(panelPlacement({ right: 24, bottom: 700 }, 72, 1440, 900, 384, 544).bottom).toBe(700 - 544 - 8);
    // Nút ở giữa màn hình thấp: trên không đủ, dưới cũng không đủ -> hạ xuống vừa màn hình (che nút).
    expect(panelPlacement({ right: 24, bottom: 400 }, 72, 1440, 900, 384, 544).bottom).toBe(900 - 544 - EDGE);
  });

  it("đọc vị trí đã lưu, bỏ chuỗi hỏng", () => {
    expect(parseOffset(JSON.stringify({ right: 10, bottom: 20 }))).toEqual({ right: 10, bottom: 20 });
    expect(parseOffset("{bad")).toBeNull();
    expect(parseOffset(JSON.stringify({ right: "a" }))).toBeNull();
    expect(parseOffset(null)).toBeNull();
  });
});
