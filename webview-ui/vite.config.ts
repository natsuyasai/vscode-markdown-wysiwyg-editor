import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@message": resolve("../src/message"),
      "@": resolve("src/"),
    },
  },
  // WebViewのリソースURLはルート直下ではないため、アセットは相対パスで参照する
  base: "./",
  build: {
    outDir: "build",
    // modulepreloadのlink要素はnonceを持てずCSPに拒否されるので、JSの先読みはしない
    modulePreload: {
      resolveDependencies: (_filename, deps) => deps.filter((dep) => dep.endsWith(".css")),
    },
    rollupOptions: {
      output: {
        entryFileNames: `assets/[name].js`,
        chunkFileNames: `assets/[name].js`,
        assetFileNames: `assets/[name].[ext]`,
      },
    },
  },
});
