/**
 * A big backup in Signal's newer format (written a piece at a time, signal-stream.ts): one chat
 * with `messages` texts and a photo every `every` messages. Prints its recovery key.
 *
 *   npx tsx --tsconfig tsconfig.json tests/signal-big-fixture.mts out.zip [messages] [every]
 */
import { writeFileSync } from "node:fs";
import { BackupStreamWriter } from "../src/lib/signal-stream";
import { newRecoveryKey } from "../src/lib/signal-backup";
import { PHOTO } from "./signal-legacy-fixture.mts";

export async function bigBackup(messages: number, every: number) {
  const key = newRecoveryKey();
  const w = await BackupStreamWriter.open(key, Uint8Array.from({ length: 16 }, (_, i) => i), { selfName: "Lazar", app: "Signal Android 7.50" });
  await w.recipient({ id: 1, kind: "self" });
  await w.recipient({ id: 2, kind: "contact", name: "Fox Mulder", aci: Uint8Array.from({ length: 16 }, (_, i) => 100 + i) });
  await w.chat(1, 2);
  const t0 = Date.UTC(2023, 0, 1);
  for (let i = 0; i < messages; i++) {
    const photos = every && i % every === 0 ? [await w.photo(PHOTO, { contentType: "image/jpeg", width: 24, height: 16 })] : [];
    await w.item({ chatId: 1, chatRecipientId: 2, authorId: i % 3 ? 2 : 1, at: t0 + i * 60_000, outgoing: i % 3 === 0, text: `Message ${i + 1}`, photos });
  }
  return { key, zip: await w.finish(), folder: w.folder };
}

if (process.argv[2]) {
  const { key, zip } = await bigBackup(Number(process.argv[3] ?? 2000), Number(process.argv[4] ?? 15));
  writeFileSync(process.argv[2], new Uint8Array(await zip.arrayBuffer()));
  console.log(key);
}
