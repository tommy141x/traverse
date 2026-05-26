import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Icons from "unplugin-icons/vite";
import UnoCSS from "unocss/vite";
import { defineConfig } from "vite";
import { voidPlugin } from "void";
import { voidSolid } from "@void/solid/plugin";

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\/(.*)$/, replacement: resolve(__dirname, "src") + "/$1" },
      { find: /^@routes\/(.*)$/, replacement: resolve(__dirname, "routes/lib") + "/$1" },
    ],
  },

  build: {
    target: "esnext",
    modulePreload: { polyfill: false },
  },

  server: { port: 3000, host: true },

  plugins: [voidPlugin(), voidSolid(), UnoCSS(), Icons({ compiler: "solid", autoInstall: false })],
});
