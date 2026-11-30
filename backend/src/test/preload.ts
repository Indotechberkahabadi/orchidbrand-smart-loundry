import os from "node:os";
import path from "node:path";

const DEFAULT_TEST_DB_URL =
  "postgresql://laundrycleanique:LaundryCleanique%402026@localhost:5434/cleanique_test";

function resolveTestDatabaseUrl(rawUrl?: string): string {
  if (!rawUrl) return DEFAULT_TEST_DB_URL;
  const parsed = new URL(rawUrl);
  parsed.pathname = "/cleanique_test";
  return parsed.toString();
}

process.env.NODE_ENV = "test";
process.env.PREMIUM_TEST_DATABASE = "isolated";
process.env.DATABASE_URL = resolveTestDatabaseUrl(process.env.DATABASE_URL);
process.env.UPLOADS_DIR =
  process.env.UPLOADS_DIR || path.join(os.tmpdir(), "cleanique-test-uploads");

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  process.env.JWT_SECRET = "cleanique-test-jwt-secret-minimum-32-bytes";
}
