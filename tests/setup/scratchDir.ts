import { mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const TMP_ROOT = fileURLToPath(new URL("../../tmp", import.meta.url));

/** Creates a unique directory under the gitignored <repo root>/tmp; the caller removes it. */
export function makeScratchDir(prefix: string): string {
  mkdirSync(TMP_ROOT, { recursive: true });
  return mkdtempSync(join(TMP_ROOT, prefix));
}
