/* The signing key and npm never meet: build.sh hides the key from everything npm installs, and in
   the workflows the job that holds the secrets runs no npm. Also: pinned actions, narrow tokens. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (f) => readFileSync(join(root, f), "utf8");

/* build.sh with stand-ins for every tool it calls; each one notes what it can see of the key */
function build(args, env) {
  const dir = mkdtempSync(join(tmpdir(), "release-"));
  try {
    for (const f of ["build.sh", "sign.sh"]) if (existsSync(join(root, f))) cpSync(join(root, f), join(dir, f));
    for (const d of ["bin", "stubs", "src/by/finance/app"]) mkdirSync(join(dir, d), { recursive: true });
    writeFileSync(join(dir, "package.json"), '{"version":"1.2.3"}');
    const log = join(dir, "calls");
    const note = (name) => `echo "${name} $1 :$(env | grep -o '^KEYSTORE[A-Z0-9_]*' | sort | tr '\\n' ' ')" >> "${log}"\n`;
    const tools = {
      npm: "",
      node: `[ "$1" = -p ] && exec "${process.execPath}" "$@"\n`,
      javac: "",
      "dalvik-exchange": "",
      aapt: 'for a; do [ "$p" = -F ] && : > "$a"; p=$a; done\n',
      zipalign: 'cp "$4" "$5"\n',
      apksigner: 'for a; do [ "$p" = --out ] && : > "$a"; p=$a; done\n',
    };
    for (const [name, body] of Object.entries(tools))
      writeFileSync(join(dir, "bin", name), `#!/bin/bash\n${note(name)}${body}exit 0\n`, { mode: 0o755 });
    execFileSync("bash", [join(dir, "build.sh"), ...args], {
      env: { PATH: `${join(dir, "bin")}:${process.env.PATH}`, ...env },
      stdio: "pipe",
    });
    return {
      calls: readFileSync(log, "utf8").trim().split("\n"),
      signed: existsSync(join(dir, "out/Talers_v1.2.3.apk")),
      unsigned: existsSync(join(dir, "out/Talers_v1.2.3-unsigned.apk")),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const secrets = { KEYSTORE: "/nowhere/release.jks", KEYSTORE_PASS: "not-a-secret", KEYSTORE_B64: "AAAA" };

// one command still builds and signs
const whole = build([], secrets);
assert.ok(whole.signed, "build.sh makes a signed APK");
assert.ok(whole.calls.some((c) => c.startsWith("npm ci ")), "npm ci ran");
for (const call of whole.calls) {
  if (call.startsWith("apksigner")) continue;
  assert.ok(call.endsWith(" :"), `the key is visible to: ${call}`);
}
// and the first half needs no key at all
const half = build(["unsigned"], {});
assert.ok(half.unsigned && !half.signed, "build.sh unsigned makes only the unsigned APK");
assert.ok(!half.calls.some((c) => c.startsWith("apksigner")), "nothing is signed");

/* the jobs of a workflow, by name */
function jobs(file) {
  const [head, body] = read(file).split(/^jobs:\n/m);
  const parts = body.split(/^ {2}([\w-]+):\n/m);
  const found = {};
  for (let i = 1; i < parts.length; i += 2) found[parts[i]] = parts[i + 1].replace(/^\s*#.*$/gm, "");
  return { head, found };
}

const npm = /\bnpm\b|build\.sh|setup-node|\bnode /;
for (const file of [".github/workflows/check.yml", ".github/workflows/release.yml"]) {
  const { head, found } = jobs(file);
  assert.match(head, /^permissions:\n {2}contents: read$/m, `${file}: the token only reads by default`);
  for (const [, ref] of read(file).matchAll(/^\s*(?:- )?uses:\s*([^\s#]+)/gm))
    if (!ref.startsWith("./")) assert.match(ref, /@[0-9a-f]{40}$/, `${file}: ${ref} is not pinned to a commit`);
  for (const [name, job] of Object.entries(found)) {
    if (job.includes("secrets.")) assert.doesNotMatch(job, npm, `${file}: job ${name} has the key and runs npm`);
    assert.ok(!/secrets:\s*inherit/.test(job), `${file}: job ${name} passes every secret on`);
    if (/contents: write/.test(job)) assert.equal(name, "publish", `${file}: only publish may write`);
    if (/npm ci|build\.sh/.test(job) && file.endsWith("release.yml"))
      assert.match(job, /no-key\.sh/, `${file}: job ${name} does not check that there is no key`);
  }
}
const release = read(".github/workflows/release.yml");
assert.match(release, /ad4aa3a454ac2acdd49af9b711cffdcbd2c0750ce5cadacbd14c77ef8006c5da/, "the key is still checked");
assert.match(read(".github/workflows/check.yml"), /pip install playwright==\d+\.\d+\.\d+/, "Playwright is pinned");

console.log("release: the key and npm are apart, actions are pinned: ok");
