import { execSync } from "node:child_process";

// Builds the test database from the real migrations before any test runs,
// so the tests exercise the same schema as production.
export default function setup() {
  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: "file:./test.db" },
  });
}
