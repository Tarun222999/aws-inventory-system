import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash, randomBytes } from "node:crypto";
import {
  access,
  mkdtemp,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const helper = fileURLToPath(
  new URL("./terraform-plan-crypto.mjs", import.meta.url),
);

async function fixture(t) {
  const parent = await realpath(tmpdir());
  const prefix = "order-platform-plan-crypto-";
  const directory = await mkdtemp(join(parent, prefix));
  t.after(async () => {
    const target = await realpath(directory);
    assert.equal(dirname(target), parent);
    assert.ok(basename(target).startsWith(prefix));
    await rm(target, { recursive: true, force: true });
  });

  const plaintext = Buffer.concat([
    Buffer.from("Dummy Terraform plan\0"),
    randomBytes(256),
  ]);
  const input = join(directory, "runtime.tfplan");
  const encrypted = join(directory, "runtime.tfplan.enc");
  const output = join(directory, "restored.tfplan");
  const env = {
    ...process.env,
    TF_PLAN_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    GITHUB_REPOSITORY: "Tarun222999/aws-inventory-system",
    GITHUB_SHA: "a".repeat(40),
    GITHUB_RUN_ID: "12345",
    GITHUB_RUN_ATTEMPT: "1",
    IMAGE_DIGEST: `sha256:${"b".repeat(64)}`,
    EXPECTED_SHA: "c".repeat(40),
    PLAN_SHA256: createHash("sha256").update(plaintext).digest("hex"),
  };
  await writeFile(input, plaintext);
  const invoke = (
    mode,
    source = input,
    destination = encrypted,
    overrides = {},
  ) =>
    spawnSync(process.execPath, [helper, mode, source, destination], {
      env: { ...env, ...overrides },
      encoding: "utf8",
    });
  const encrypt = () => {
    const result = invoke("encrypt");
    assert.equal(result.status, 0, result.stderr);
  };
  return {
    directory,
    plaintext,
    input,
    encrypted,
    output,
    env,
    invoke,
    encrypt,
  };
}

async function assertRejected(result, output) {
  assert.notEqual(result.status, 0);
  await assert.rejects(access(output), { code: "ENOENT" });
}

test("round-trips exact bytes and uses fresh encryption randomness", async (t) => {
  const f = await fixture(t);
  f.encrypt();
  const second = join(f.directory, "second.enc");
  assert.equal(f.invoke("encrypt", f.input, second).status, 0);
  const protectedBytes = await readFile(f.encrypted);
  assert.equal(protectedBytes.includes(f.plaintext), false);
  assert.notDeepEqual(protectedBytes, await readFile(second));
  const result = f.invoke("decrypt", f.encrypted, f.output);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(await readFile(f.output), f.plaintext);
  if (process.platform !== "win32") {
    assert.equal((await stat(f.output)).mode & 0o777, 0o600);
  }
});

test("rejects a wrong key without releasing plaintext", async (t) => {
  const f = await fixture(t);
  f.encrypt();
  const wrongKey = randomBytes(32).toString("base64");
  const result = f.invoke("decrypt", f.encrypted, f.output, {
    TF_PLAN_ENCRYPTION_KEY: wrongKey,
  });
  await assertRejected(result, f.output);
  assert.equal(result.stderr.includes(wrongKey), false);
});

test("rejects changes to every bound workflow field", async (t) => {
  const f = await fixture(t);
  f.encrypt();
  const changes = {
    GITHUB_REPOSITORY: "other/repository",
    GITHUB_SHA: "d".repeat(40),
    GITHUB_RUN_ID: "99999",
    GITHUB_RUN_ATTEMPT: "2",
    IMAGE_DIGEST: `sha256:${"e".repeat(64)}`,
    EXPECTED_SHA: "f".repeat(40),
    PLAN_SHA256: "0".repeat(64),
  };
  for (const [name, value] of Object.entries(changes)) {
    const output = join(f.directory, `${name}.tfplan`);
    await assertRejected(
      f.invoke("decrypt", f.encrypted, output, { [name]: value }),
      output,
    );
  }
});

test("rejects tampered header, nonce, authentication tag and ciphertext", async (t) => {
  const f = await fixture(t);
  f.encrypt();
  const original = await readFile(f.encrypted);
  for (const offset of [0, 8, 20, 36]) {
    const altered = Buffer.from(original);
    altered[offset] ^= 1;
    const input = join(f.directory, `tampered-${offset}.enc`);
    const output = join(f.directory, `tampered-${offset}.tfplan`);
    await writeFile(input, altered);
    await assertRejected(f.invoke("decrypt", input, output), output);
  }
});

test("rejects truncated input without creating a plan", async (t) => {
  const f = await fixture(t);
  await writeFile(f.encrypted, Buffer.from("TFPLAN01"));
  await assertRejected(f.invoke("decrypt", f.encrypted, f.output), f.output);
});

test("refuses to encrypt bytes that changed after review", async (t) => {
  const f = await fixture(t);
  await writeFile(
    f.input,
    Buffer.concat([f.plaintext, Buffer.from("changed")]),
  );
  await assertRejected(f.invoke("encrypt"), f.encrypted);
});

test("rejects missing, malformed and incorrectly sized keys", async (t) => {
  const f = await fixture(t);
  for (const key of [
    "",
    "invalid",
    randomBytes(31).toString("base64"),
    `${f.env.TF_PLAN_ENCRYPTION_KEY}!`,
  ]) {
    await assertRejected(
      f.invoke("encrypt", f.input, f.encrypted, {
        TF_PLAN_ENCRYPTION_KEY: key,
      }),
      f.encrypted,
    );
  }
});

test("rejects missing context and invalid fingerprints", async (t) => {
  const f = await fixture(t);
  await assertRejected(
    f.invoke("encrypt", f.input, f.encrypted, { GITHUB_RUN_ID: "" }),
    f.encrypted,
  );
  await assertRejected(
    f.invoke("encrypt", f.input, f.encrypted, { PLAN_SHA256: "invalid" }),
    f.encrypted,
  );
});

test("preserves an existing output file in both modes", async (t) => {
  const f = await fixture(t);
  f.encrypt();
  const sentinel = Buffer.from("Existing file must survive");
  await writeFile(f.output, sentinel);
  assert.notEqual(f.invoke("decrypt", f.encrypted, f.output).status, 0);
  assert.deepEqual(await readFile(f.output), sentinel);
  const original = await readFile(f.encrypted);
  assert.notEqual(f.invoke("encrypt").status, 0);
  assert.deepEqual(await readFile(f.encrypted), original);
});
