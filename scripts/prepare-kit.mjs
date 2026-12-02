// The upstream v0.2.0 source archive does not ship dist. Build the original
// components locally after npm ci; the locked tarball pins upstream content.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
const kit = resolve("node_modules/ic-kit");
execFileSync(
  process.execPath,
  ["node_modules/typescript/bin/tsc", "-p", `${kit}/tsconfig.build.json`],
  { stdio: "inherit" },
);
await build({
  configFile: false,
  root: kit,
  plugins: [react()],
  build: {
    emptyOutDir: false,
    copyPublicDir: false,
    lib: {
      entry: `${kit}/src/index.ts`,
      name: "IcKit",
      formats: ["es"],
      fileName: "ic-kit",
      cssFileName: "ic-kit",
    },
    rollupOptions: {
      external: ["react", "react-dom", "react/jsx-runtime"],
      output: { assetFileNames: "ic-kit[extname]" },
    },
  },
});
