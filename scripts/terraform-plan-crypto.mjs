import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { Buffer } from "node:buffer";

const [mode, inputPath, outputPath] = process.argv.slice(2);

if (!["encrypt", "decrypt"].includes(mode) || !inputPath || !outputPath) {
  throw new Error(
    "Usage: terraform-plan-crypto.mjs encrypt|decrypt input output",
  );
}

const keyText = process.env.TF_PLAN_ENCRYPTION_KEY?.trim() ?? "";
const key = Buffer.from(keyText, "base64");

if (key.length !== 32 || key.toString("base64") !== keyText) {
  throw new Error("A valid 32-byte encryption key is required");
}

const contextNames = [
  "GITHUB_REPOSITORY",
  "GITHUB_SHA",
  "GITHUB_RUN_ID",
  "GITHUB_RUN_ATTEMPT",
  "IMAGE_DIGEST",
  "EXPECTED_SHA",
  "PLAN_SHA256",
];

const context = Object.fromEntries(
  contextNames.map((name) => {
    const value = process.env[name];
    if (!value) throw new Error(`Missing ${name}`);
    return [name, value];
  }),
);

if (!/^[0-9a-f]{64}$/.test(context.PLAN_SHA256)) {
  throw new Error("Invalid plan fingerprint");
}

const associatedData = Buffer.from(JSON.stringify(context));
const header = Buffer.from("TFPLAN01");

function verifyFingerprint(contents) {
  const actual = createHash("sha256").update(contents).digest("hex");
  if (actual !== context.PLAN_SHA256) {
    throw new Error("Plan fingerprint mismatch");
  }
}

const source = await readFile(inputPath);
let result;

if (mode === "encrypt") {
  verifyFingerprint(source);

  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce, {
    authTagLength: 16,
  });
  cipher.setAAD(associatedData);

  const ciphertext = Buffer.concat([cipher.update(source), cipher.final()]);
  result = Buffer.concat([header, nonce, cipher.getAuthTag(), ciphertext]);
} else {
  if (source.length < 36 || !source.subarray(0, 8).equals(header)) {
    throw new Error("Invalid encrypted plan");
  }

  const nonce = source.subarray(8, 20);
  const authenticationTag = source.subarray(20, 36);
  const ciphertext = source.subarray(36);

  const decipher = createDecipheriv("aes-256-gcm", key, nonce, {
    authTagLength: 16,
  });
  decipher.setAAD(associatedData);
  decipher.setAuthTag(authenticationTag);

  result = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  verifyFingerprint(result);
}

await writeFile(outputPath, result, { mode: 0o600, flag: "wx" });
console.log("Plan file processed successfully.");
