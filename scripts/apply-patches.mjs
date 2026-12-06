// postinstall: patch-package, made to survive a cached node_modules. A build server that keeps
// node_modules from the last build (Vercel) has the old version of a patch already applied, so a
// changed patch won't go on: then each patched package is put back as published (npm pack) and
// the patches applied again.
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", ...opts });
const patch = () => run("npx", ["--no-install", "patch-package", "--error-on-fail"]);

try {
  patch();
} catch {
  console.log("Patches didn't apply on top of what's installed: putting the patched packages back as published.");
  for (const file of readdirSync("patches").filter((f) => f.endsWith(".patch"))) {
    // "@scope+name+1.2.3.patch" → "@scope/name", "1.2.3"
    const parts = file.replace(/\.patch$/, "").split("+");
    const version = parts.pop();
    const name = parts.join("/");
    const dir = mkdtempSync(join(tmpdir(), "repatch-"));
    run("npm", ["pack", `${name}@${version}`, "--silent", "--pack-destination", dir], { stdio: ["ignore", "ignore", "inherit"] });
    const tgz = readdirSync(dir).find((f) => f.endsWith(".tgz"));
    run("tar", ["xzf", join(dir, tgz), "-C", dir]);
    cpSync(join(dir, "package"), join("node_modules", name), { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  }
  patch();
}
