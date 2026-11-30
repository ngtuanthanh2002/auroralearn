import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    // Test hiện tại là logic thuần → môi trường node (nhanh). Test cần DOM thì thêm dòng
    // `// @vitest-environment jsdom` ở đầu file.
    environment: "node",
  },
});
