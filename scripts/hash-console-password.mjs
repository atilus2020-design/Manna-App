#!/usr/bin/env node
// Prints a CONSOLE_PASSWORD_HASH value for the Agent Console (docs/05 §6, runbook §2/§4).
// Owner: agent-console-engineer; changes need security-expert review.
//
//   npm run console:hash                      # interactive: asks twice, nothing is echoed
//   printf '%s' "$PW" | npm run -s console:hash   # non-interactive: reads the password from stdin
//
// Output: scrypt$N$r$p$saltB64$hashB64 (N=2^17, r=8, p=1, 16-byte random salt, 32-byte key, base64url).
// Must match parsePasswordHash()/checkPassword() in netlify/functions/_lib/auth.mts.
// The password is never written anywhere: only the hash goes to stdout. Prompts go to stderr.

import { randomBytes, scrypt } from "node:crypto";

const N = 2 ** 17;
const R = 8;
const P = 1;
const KEYLEN = 32;
const MAXMEM = 256 * 1024 * 1024;
const MIN_LENGTH = 12;
const MAX_BYTES = 1024;

/** Reads one line from a TTY with echo off. */
function promptHidden(question) {
  return new Promise((resolve, reject) => {
    const { stdin, stderr } = process;
    stderr.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const done = (err) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener("data", onData);
      stderr.write("\n");
      if (err) reject(err);
      else resolve(value);
    };
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n" || ch === "\u0004") return done();
        if (ch === "\u0003") return done(new Error("cancelled"));
        if (ch === "\u007f" || ch === "\b") value = [...value].slice(0, -1).join("");
        else if (ch >= " ") value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

async function readStdin() {
  const chunks = [];
  let total = 0;
  for await (const c of process.stdin) {
    total += c.length;
    if (total > MAX_BYTES + 2) throw new Error(`password is longer than ${MAX_BYTES} bytes`);
    chunks.push(c);
  }
  // Drop one trailing newline (echo/heredoc), nothing else.
  return Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "");
}

export function hashConsolePassword(password, salt = randomBytes(16)) {
  return new Promise((resolve, reject) => {
    scrypt(Buffer.from(password.normalize("NFC"), "utf8"), salt, KEYLEN, { N, r: R, p: P, maxmem: MAXMEM }, (err, dk) => {
      if (err) return reject(err);
      resolve(["scrypt", N, R, P, salt.toString("base64url"), dk.toString("base64url")].join("$"));
    });
  });
}

async function main() {
  let password;
  if (process.stdin.isTTY) {
    password = await promptHidden("Console password: ");
    const again = await promptHidden("Repeat it: ");
    if (again !== password) throw new Error("the two entries differ");
  } else {
    password = await readStdin();
  }
  if ([...password].length < MIN_LENGTH) throw new Error(`use at least ${MIN_LENGTH} characters (a long random passphrase)`);
  if (Buffer.byteLength(password, "utf8") > MAX_BYTES) throw new Error(`password is longer than ${MAX_BYTES} bytes`);
  process.stdout.write((await hashConsolePassword(password)) + "\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    process.stderr.write(`console:hash: ${e instanceof Error ? e.message : "failed"}\n`);
    process.exit(1);
  });
}
