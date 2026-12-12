import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { expect, test } from "vitest";

// Every naira amount in the UI must be formatted by lib/money.ts. This test
// fails if any other source file in web/ formats money on its own.
// Tests are not scanned, so they can name ₦ in expectations.

const webRoot = join(__dirname, "..");
const scannedDirs = ["app", "components", "lib"];
const allowed = new Set(["lib/money.ts"]);

const forbidden: { pattern: RegExp; why: string }[] = [
  { pattern: /₦|&#8358;|\\u20a6/i, why: "naira sign outside lib/money.ts: use formatNaira" },
  { pattern: /\bNGN\b/, why: "NGN currency code: use formatNaira" },
  { pattern: /\.toLocaleString\(/, why: "toLocaleString: use formatNaira" },
  { pattern: /Intl\.NumberFormat/, why: "Intl.NumberFormat: use formatNaira" },
  { pattern: /\.toFixed\(/, why: "toFixed suggests float money: use integer kobo and formatNaira" },
];

function sourceFiles(dir: string): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return []; // folder not created yet, e.g. components/
  }
  return entries.flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|js|jsx|mjs)$/.test(entry.name) ? [path] : [];
  });
}

test("only lib/money.ts formats money", () => {
  const problems: string[] = [];
  for (const dir of scannedDirs) {
    for (const file of sourceFiles(join(webRoot, dir))) {
      const rel = relative(webRoot, file).split(sep).join("/");
      if (allowed.has(rel)) continue;
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          for (const { pattern, why } of forbidden) {
            if (pattern.test(line)) problems.push(`${rel}:${i + 1}: ${why}`);
          }
        });
    }
  }
  expect(problems).toEqual([]);
});
