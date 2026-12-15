import { execSync } from "node:child_process";

// Brings the test database up to date with the real migrations before any test runs,
// so the tests exercise the same schema (and exclusion constraint) as production.
export default function setup() {
  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: {
      ...process.env,
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      DATABASE_URL_UNPOOLED: process.env.TEST_DATABASE_URL_UNPOOLED,
    },
  });
}
