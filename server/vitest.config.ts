import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["./tests/global-setup.ts"],
    // Tests use their own database file, so they can never touch your real dev.db data.
    env: {
      DATABASE_URL: "file:./test.db",
      JWT_SECRET: "test-secret-not-for-production",
      CLIENT_ORIGIN: "http://localhost:5173",
    },
    // Test files share one SQLite file, so run them one at a time.
    fileParallelism: false,
    testTimeout: 20000,
  },
});
