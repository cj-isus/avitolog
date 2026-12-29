import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  root: "demo", base: "./", publicDir: false,
  plugins: [react(), {
    name: "demo-license-inventory",
    apply: (_config, { mode }) => mode !== "landing",
    generateBundle(_, bundle) {
      const dependencies = new Set<string>();
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        for (const id of chunk.moduleIds) {
          const path = id.replaceAll("\\", "/").match(/(?:^|\/)(node_modules\/(?:@[^/]+\/)?[^/]+(?:\/node_modules\/(?:@[^/]+\/)?[^/]+)*)\//);
          if (path) dependencies.add(path[1]!);
        }
      }
      this.emitFile({ type: "asset", fileName: "dependencies.json", source: JSON.stringify([...dependencies].sort()) });
    },
  }],
  build: { outDir: "../demo-dist", emptyOutDir: true, assetsInlineLimit: 100_000, sourcemap: false },
  server: {
    host: "127.0.0.1", port: 4192, strictPort: true,
    fs: { allow: [process.cwd(), fileURLToPath(new URL("../landing/", import.meta.url))] },
  },
  preview: { host: "127.0.0.1", port: 4193, strictPort: true },
});
