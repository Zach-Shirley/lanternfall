import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// BASE_PATH lets the Foundry Arcade self-host the game at /play/lanternfall/.
// The default "./" keeps every asset relative so the build works from any folder.
export default defineConfig({
  base: process.env.BASE_PATH || "./",
  plugins: [react()],
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 60000
  }
});
