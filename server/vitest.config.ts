import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";

// Locally, the test database address lives in server/.env.test (never committed).
// In CI, the workflow supplies the same variables.
if (existsSync(".env.test")) process.loadEnvFile(".env.test");

// The tests delete every row, so refuse to run without an explicit test database.
// Falling back to the development database would wipe its data.
if (!process.env.TEST_DATABASE_URL || !process.env.TEST_DATABASE_URL_UNPOOLED) {
  throw new Error("Set TEST_DATABASE_URL and TEST_DATABASE_URL_UNPOOLED. See .env.test.example.");
}

export default defineConfig({
  test: {
    globalSetup: ["./tests/global-setup.ts"],
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      DATABASE_URL_UNPOOLED: process.env.TEST_DATABASE_URL_UNPOOLED,
      JWT_SECRET: "test-secret-not-for-production",
      CLIENT_ORIGIN: "http://localhost:5173",
    },
    // Test files share one database, so run them one at a time.
    fileParallelism: false,
    // A sleeping Neon database can take a few seconds to wake on the first query.
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
