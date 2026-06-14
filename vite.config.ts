import { defineConfig } from "vite";

export default defineConfig({
  server: {
    open: true,
    port: 5173,
    strictPort: true,
    hmr: false,
  },
  build: {
    target: "es2020",
  },
});
