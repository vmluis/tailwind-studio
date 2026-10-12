import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
// @ts-expect-error type error without @types/node package
import process from "node:process";
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [react(), tailwindcss()],

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    // Reproduce the packaged app's CSP in dev so e2e catches policy regressions.
    headers: {
      "Content-Security-Policy":
        "default-src 'self' asset: http://asset.localhost; img-src 'self' data: asset: http://asset.localhost blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; script-src 'self' 'unsafe-inline' blob:; font-src 'self' data: asset: http://asset.localhost https://fonts.gstatic.com; connect-src 'self' ipc: http://ipc.localhost ws://localhost:1420 ws://localhost:1421; frame-src 'self' data: blob: about:srcdoc about:blank; object-src 'none'",
    },
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },

  // Vitest configuration (unit + integration tests)
  test: {
    environment: "happy-dom",
    include: ["tests/**/*.test.ts", "src/**/*.test.ts"],
    environmentMatchGlobs: [["src/core/**", "happy-dom"]],
  },
}));
