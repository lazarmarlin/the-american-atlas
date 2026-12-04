/**
 * Checks the Signal backup code without a browser:
 *   npx tsx --tsconfig tsconfig.json tests/signal-backup-test.mts
 *
 * - Key derivation against libsignal's own test vectors (key.rs).
 * - A backup written and read back, photo included; a wrong key refused.
 * - An older Android .backup, built here the way Signal's BackupFrameOutputStream
 *   writes one, read back: texts, a photo, a group, names.
 */
import { backupIdOf, backupKeyOf, hex, mediaFileOf, messageKeysOf, newRecoveryKey, openMediaFile, readBackup, readRecoveryKey, showRecoveryKey, writeBackup } from "../src/lib/signal-backup";
import { readLegacyBackup } from "../src/lib/signal-legacy";
import { PHOTO, legacyBackup } from "./signal-legacy-fixture.mts";

let failed = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
  if (!ok) failed++;
}
const unhex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));

// libsignal rust/message-backup/src/key.rs
{
  const aep = "dtjs858asj6tv0jzsqrsmj0ubp335pisj98e9ssnss8myoc08drhtcktyawvx45l";
  const aci = unhex("659aa5f4a28dfcc11ea1b997537a3d95");
  const bk = await backupKeyOf(aep);
  const k = await messageKeysOf(bk, await backupIdOf(bk, aci));
  check("message backup key matches libsignal", hex(k.hmac) === "f425e22a607c529717e1e1b29f9fe139f9d1c7e7d01e371c7753c544a3026649" && hex(k.aes) === "e143f4ad5668d8bfed2f88562f0693f53bda2c0e55c9d71730f30e24695fd6df");
}

// Round trip.
{
  const key = newRecoveryKey();
  check("recovery key reads back from how it's shown", readRecoveryKey(showRecoveryKey(key)) === key && readRecoveryKey(showRecoveryKey(key).replace(/O/g, "#").replace(/0/g, "=")) === key);
  const photo = new Uint8Array(5000).map((_, i) => (i * 7) % 251);
  const out = await writeBackup(key, crypto.getRandomValues(new Uint8Array(16)), {
    selfName: "Lazar",
    app: "The American Atlas",
    recipients: [
      { id: 1, kind: "self" },
      { id: 2, kind: "contact", name: "Bo", aci: crypto.getRandomValues(new Uint8Array(16)) },
      { id: 3, kind: "group", name: "Road trip" },
    ],
    chats: [
      { id: 1, recipientId: 2 },
      { id: 2, recipientId: 3 },
    ],
    items: [
      { chatId: 1, authorId: 2, at: 1000, outgoing: false, text: "hi", photos: [] },
      { chatId: 1, authorId: 1, at: 2000, outgoing: true, text: "look", photos: [{ data: photo, contentType: "image/jpeg", width: 4, height: 3 }] },
      { chatId: 2, authorId: 2, at: 3000, outgoing: false, text: "group hey", photos: [] },
    ],
  });
  const c = await readBackup(key, out.files[`${out.folder}/metadata`], out.files[`${out.folder}/main`]);
  check("folder named like Signal's", /^signal-backup-\d{4}(-\d\d){5}$/.test(out.folder));
  check("account and app read back", c.name === "Lazar" && c.app === "The American Atlas");
  check("recipients read back", c.recipients.get(2)?.kind === "contact" && (c.recipients.get(3) as { name: string }).name === "Road trip");
  check("items read back", c.items.map((i) => `${i.text}:${i.outgoing}`).join(",") === "hi:false,look:true,group hey:false");
  const file = await mediaFileOf(c.items[1].photos[0]);
  const back = file && out.files[file] ? await openMediaFile(c.items[1].photos[0], out.files[file]) : null;
  check("photo opens to the same bytes", !!back && back.length === photo.length && back.every((v, i) => v === photo[i]));
  let refused = "";
  try {
    await readBackup(newRecoveryKey(), out.files[`${out.folder}/metadata`], out.files[`${out.folder}/main`]);
  } catch (e) {
    refused = (e as Error).message;
  }
  check("wrong key refused", /doesn't open/.test(refused));
}

// An older .backup, written like Signal-Android's BackupFrameOutputStream (version 1).
{
  const blob = new Blob([await legacyBackup()]);

  const kept: Uint8Array[] = [];
  const result = await readLegacyBackup(blob, "12345 12345 12345 12345 12345 12345", async (bytes) => {
    kept.push(bytes.slice());
    return `p${kept.length}`;
  });
  const dana = result.chats.find((c) => c.title === "Dana Scully");
  const camp = result.chats.find((c) => c.title === "Camping crew");
  check("legacy: chats and names", !!dana && !!camp && camp.group);
  check("legacy: texts in order, mine marked", dana?.items.map((i) => `${i.mine ? "me" : i.from}:${i.text}`).join("|") === "Dana Scully:The truth is out there|me:Here's the cabin");
  check("legacy: photo kept with its message", kept.length === 1 && kept[0].join(",") === PHOTO.join(",") && dana?.items[1].photos[0] === "p1");
  check("legacy: older edit and call left out", camp?.items.length === 1 && camp.items[0].text === "Tents packed");
  let refused = "";
  try {
    await readLegacyBackup(blob, "999999999999999999999999999999", async () => "");
  } catch (e) {
    refused = (e as Error).message;
  }
  check("legacy: wrong passphrase refused", /passphrase doesn't open/.test(refused));
}

console.log(failed ? `${failed} FAILED` : "ALL PASS");
process.exit(failed ? 1 : 0);
