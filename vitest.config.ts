import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  // Vite 8 (via Vitest 4) transforms TSX with Oxc; Next keeps tsconfig "jsx": "preserve".
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
