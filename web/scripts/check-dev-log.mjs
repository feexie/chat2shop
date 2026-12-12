// Fails if the running `npm run dev` session has logged prerender or
// Instant Navigation validation errors (for example "Next.js encountered the
// unstable value Date.now() while prerendering").
//
// Why a log check: Next.js runs this validation only for real browser page
// loads in `next dev`, so unit tests and `next build` cannot see it.
//
// Use: start `npm run dev`, open each dashboard page in the browser while
// signed in, then run `npm run check:dev-log` in a second terminal.
// The log restarts with every `npm run dev`, so it covers this session only.
// Timestamps count from when the dev server started. To ignore older lines:
//   npm run check:dev-log -- --since 00:42:00
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const logPath = join(import.meta.dirname, "..", ".next", "dev", "logs", "next-development.log");
const patterns = [
  /while prerendering/i,
  /blocking-prerender/i,
  /next-prerender/i,
  /instant-navigation-validation/i,
  /Uncached data was accessed outside of <Suspense>/i,
];

const sinceIndex = process.argv.indexOf("--since");
const since = sinceIndex > 0 ? process.argv[sinceIndex + 1] : undefined;
if (since !== undefined && !/^\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(since)) {
  console.error('Use --since HH:MM:SS, time since "npm run dev" started, e.g. --since 00:42:00');
  process.exit(2);
}

if (!existsSync(logPath)) {
  console.log(`No dev log yet at ${logPath}. Start "npm run dev" and open some pages first.`);
  process.exit(0);
}

const problems = [];
for (const line of readFileSync(logPath, "utf8").split(/\r?\n/)) {
  if (!line.trim()) continue;
  let entry;
  try {
    entry = JSON.parse(line);
  } catch {
    continue;
  }
  if (since && String(entry.timestamp ?? "") < since) continue;
  const message = String(entry.message ?? "");
  if (patterns.some((pattern) => pattern.test(message))) {
    problems.push(`${entry.timestamp} ${message.split("\n")[0]}`);
  }
}

if (problems.length > 0) {
  console.error(`Found ${problems.length} prerender error(s) in this dev session:\n`);
  for (const problem of problems) console.error(`  ${problem}`);
  console.error(`\nFull details: ${logPath}`);
  process.exit(1);
}
console.log(`No prerender errors in this dev session${since ? ` since ${since}` : ""}.`);
