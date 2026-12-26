// Simulates exhausted storage: files still open, but writing data to them fails with ENOSPC.
import type { FileHandle } from "node:fs/promises";

type FsPromises = typeof import("node:fs/promises");

export const diskFull = { active: false };

export function withDiskFull(actual: FsPromises): FsPromises {
  const fail = async () => {
    throw Object.assign(new Error("ENOSPC: no space left on device, write"), { code: "ENOSPC" });
  };
  const open = async (...args: Parameters<FsPromises["open"]>): Promise<FileHandle> => {
    const handle = await actual.open(...args);
    return diskFull.active ? Object.assign(handle, { write: fail, writeFile: fail, appendFile: fail }) : handle;
  };
  return { ...actual, open };
}
