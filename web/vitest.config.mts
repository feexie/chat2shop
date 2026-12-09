import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Setup follows node_modules/next/dist/docs/app/guides/testing/vitest.md,
// using Vite's built-in tsconfig paths support for the "@/*" alias.
export default defineConfig({
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.{ts,tsx}"],
  },
});
