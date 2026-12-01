/**
 * Critter's posts and accounts from /critter: every JSON file in /critter/posts and
 * /critter/accounts, in file-name order, bundled with the app. Rows that break the rules
 * (/critter/rules.mjs) are left out; `npm run critter:check` lists them.
 */
import { checkAccount, checkPost } from "../../critter/rules.mjs";
import type { Account, Kind, Template } from "@/lib/critter";

const postFiles = import.meta.glob("/critter/posts/*.json", { eager: true, import: "default" }) as Record<string, unknown>;
const accountFiles = import.meta.glob("/critter/accounts/*.json", { eager: true, import: "default" }) as Record<string, unknown>;
const rowsOf = (files: Record<string, unknown>) =>
  Object.keys(files)
    .sort()
    .flatMap((f) => (Array.isArray(files[f]) ? (files[f] as unknown[]) : []));

const seenPosts = new Set<string>();
export const CONTENT_POSTS: Template[] = [];
for (const row of rowsOf(postFiles)) {
  const { post } = checkPost(row);
  if (!post || seenPosts.has(post.text.toLowerCase())) continue;
  seenPosts.add(post.text.toLowerCase());
  CONTENT_POSTS.push({ kind: post.kind as Kind, text: post.text });
}

const seenHandles = new Set<string>();
export const CONTENT_ACCOUNTS: Account[] = [];
for (const row of rowsOf(accountFiles)) {
  const { account } = checkAccount(row);
  if (!account || seenHandles.has(account.handle.toLowerCase())) continue;
  seenHandles.add(account.handle.toLowerCase());
  CONTENT_ACCOUNTS.push({ ...account, kinds: account.kinds as Kind[] });
}
