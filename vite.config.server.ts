import { defineConfig } from "vite";
import path from "node:path";
import { builtinModules } from "node:module";
import pkg from "./package.json";

// Server build configuration
export default defineConfig({
  build: {
    lib: {
      entry: path.resolve(__dirname, "server/node-build.ts"),
      name: "server",
      fileName: "production",
      formats: ["es"],
    },
    outDir: "dist/server",
    target: "node22",
    ssr: true,
    rollupOptions: {
      // Runtime dependencies (express, pg, bcryptjs, …) stay real imports and are
      // installed in the production image by `npm ci --omit=dev`; Node built-ins
      // are never bundled. Deriving both lists means a new dependency can't be
      // forgotten here.
      external: [
        ...builtinModules,
        ...builtinModules.map((name) => `node:${name}`),
        ...Object.keys(pkg.dependencies ?? {}),
      ],
      output: {
        format: "es",
        entryFileNames: "[name].mjs",
      },
    },
    minify: false, // Keep readable for debugging
    sourcemap: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./client"),
      "@shared": path.resolve(__dirname, "./shared"),
    },
  },
  define: {
    "process.env.NODE_ENV": '"production"',
  },
});
