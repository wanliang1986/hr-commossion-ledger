import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // 用相对路径：GitHub Pages 的项目页挂在 /hr-commossion-ledger/ 下，写绝对路径容易把仓库名拼错
  // （之前曾写成 /hr-commission-ledger/，少一个 s，导致线上资源全部 404）
  base: "./",
  server: { host: "127.0.0.1", port: 5173 },
  // xlsx 只在点击上传时才动态 import；必须显式预构建，否则 dev 下首次点击会触发运行时预构建，
  // 依赖哈希在页面加载后发生变化，直接导致动态 import 失败（Failed to fetch dynamically imported module）
  optimizeDeps: { include: ["xlsx"] },
  build: { outDir: "docs", emptyOutDir: true },
});
