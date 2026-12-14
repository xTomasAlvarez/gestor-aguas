import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test/setupTests.js"],
    include: [
      "src/**/__tests__/**/*.test.{js,jsx}",
      "src/**/__tests__/**/*.properties.test.{js,jsx}",
    ],
    exclude: ["e2e/**", "node_modules/**", "dist/**"],
  },
});
