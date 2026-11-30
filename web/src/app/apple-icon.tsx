import { ImageResponse } from "next/og";

// Icon cho màn hình chính iOS. Dùng chính mô-típ dãy phím trong logo Aurora (navy #0e186f, mint #17e0bc).
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0e186f" }}>
        <div style={{ display: "flex", gap: 9 }}>
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ position: "relative", display: "flex", width: 32, height: 78, background: "#17e0bc", borderRadius: 6 }}>
              {i < 2 && (
                <div style={{ position: "absolute", right: -9, top: 0, width: 16, height: 46, background: "#0e186f", borderRadius: 4 }} />
              )}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
