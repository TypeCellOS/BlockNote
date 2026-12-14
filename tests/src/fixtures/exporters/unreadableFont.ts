import { openAsBlob } from "node:fs";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export async function unreadableFontBlob(): Promise<Blob> {
  const directory = await mkdtemp(join(tmpdir(), "blocknote-font-"));
  const file = join(directory, "font.ttf");
  try {
    await writeFile(file, new Uint8Array([0, 1, 0, 0]));
    try {
      return await openAsBlob(file);
    } finally {
      await unlink(file);
    }
  } finally {
    await rmdir(directory);
  }
}
