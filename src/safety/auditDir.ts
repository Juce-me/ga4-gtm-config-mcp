import { fileURLToPath } from "node:url";

// <package root>/.audit from both src/safety and dist/safety, independent of the working directory.
export const AUDIT_DIR = fileURLToPath(new URL("../../.audit", import.meta.url));
