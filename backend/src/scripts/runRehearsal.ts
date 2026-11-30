import postgres from "postgres";

const DEFAULT_REHEARSAL_DB_URL =
  "postgresql://laundrycleanique:LaundryCleanique%402026@localhost:5434/cleanique_test_legacy";

function resolveRehearsalUrl(rawUrl?: string): string {
  if (!rawUrl) return DEFAULT_REHEARSAL_DB_URL;
  const parsed = new URL(rawUrl);
  if (parsed.pathname === "/cleanique_test_legacy") return parsed.toString();
  parsed.pathname = "/cleanique_test_legacy";
  return parsed.toString();
}

const rehearsalUrl = resolveRehearsalUrl(
  process.env.REHEARSAL_DATABASE_URL || process.env.DATABASE_URL
);
const parsed = new URL(rehearsalUrl);
if (parsed.pathname !== "/cleanique_test_legacy") {
  throw new Error("Rehearsal runner only permits /cleanique_test_legacy");
}

const sql = postgres(rehearsalUrl, { onnotice: () => {} });
try {
  await sql`DROP SCHEMA IF EXISTS public CASCADE`;
  await sql`CREATE SCHEMA public`;
} finally {
  await sql.end();
}

const proc = Bun.spawnSync(["bun", "src/scripts/rehearseProductionV1.ts"], {
  env: {
    ...process.env,
    NODE_ENV: "test",
    PREMIUM_TEST_DATABASE: "isolated",
    REHEARSAL_DATABASE_URL: rehearsalUrl,
  },
  stdout: "inherit",
  stderr: "inherit",
});

process.exit(proc.exitCode ?? 1);
