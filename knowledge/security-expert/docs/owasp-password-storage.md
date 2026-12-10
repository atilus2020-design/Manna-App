# OWASP Password Storage Cheat Sheet
Source: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
Retrieved: 2026-12-10

Related page attempted: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
was fetched only as an automatic summary (full text not retrieved), so no specific numbers from
it are used here. Its summary lists brute-force defences (lockout, CAPTCHA, logging), MFA and
generic error messages; read the full page before citing it.

## Recommendations (as stated)
- **Argon2id**, minimum m=19 MiB, t=2, p=1. Equivalent alternatives listed:
  m=47104 (46 MiB) t=1 p=1; m=19456 (19 MiB) t=2 p=1; m=12288 (12 MiB) t=3 p=1;
  m=9216 (9 MiB) t=4 p=1; m=7168 (7 MiB) t=5 p=1. (The first two: "Do not use with Argon2i".)
- If Argon2id is not available, **scrypt** with one of:
  N=2^17 (128 MiB) r=8 p=1 · N=2^16 (64 MiB) r=8 p=2 · N=2^15 (32 MiB) r=8 p=3 ·
  N=2^14 (16 MiB) r=8 p=5 · N=2^13 (8 MiB) r=8 p=10.
- **bcrypt** only for legacy systems: work factor ≥ 10, input limit 72 bytes. Pre-hashing is
  dangerous (null bytes, "password shucking"); if needed, `bcrypt(base64(hmac-sha384(password, pepper)))`.
- **PBKDF2** when FIPS-140 is required: HMAC-SHA-256 600,000 iterations; HMAC-SHA-512 220,000;
  HMAC-SHA-1 1,400,000 (legacy only).
- Fast hashes (MD5, SHA-1, SHA-256) are not suitable. Never encrypt passwords unless the
  plaintext is genuinely needed for another system.
- Salt: unique, random per password (libraries usually do this).
- Pepper: optional defence in depth; shared secret stored **separately** from the hashes (vault/HSM);
  pre-hash or post-hash (HMAC) variants. Rotating it forces password resets.
- Work factor: "calculating a hash should take less than one second"; too high is a DoS lever.
  Store algorithm and parameters with the hash (e.g. PHC string format) so they can be upgraded.
- Accept all Unicode, do not reduce entropy before hashing, and handle NULL bytes.
- PBKDF2 with long passwords: some implementations re-hash per iteration → DoS (Django 2013).
  Bound input length.

## Manna application (opinion)
- Node has no built-in Argon2id; `node:crypto` has `scrypt`, so Manna uses scrypt N=2^17, r=8,
  p=1 (docs/05 §6 says scrypt). Verified locally: ~330 ms per hash on the dev box.
- **Gotcha (verified in Node 22.23.5):** `crypto.scrypt` with N=2^17, r=8 throws
  `ERR_CRYPTO_INVALID_SCRYPT_PARAMS ... memory limit exceeded` unless `maxmem` is raised above
  128 MiB (default is 32 MiB). See `../examples/password-gate.mts`.
- 128 MiB per login fits in the default 1024 MB Netlify function memory; combined with a login
  rate limit it also bounds DoS.
- As built (commit 5b959c8, `netlify/functions/_lib/auth.mts`, docs/05 §6): the only password
  env var is `CONSOLE_PASSWORD_HASH` = `scrypt$N$r$p$saltB64$hashB64` (PHC-like: algorithm and
  parameters stored with the hash, as OWASP advises), in a secret, Functions-scoped,
  Production-only env var. Generate it with `npm run console:hash`
  (`scripts/hash-console-password.mjs`, reads the passphrase twice without echo). No plaintext
  password is configured anywhere. A missing or malformed value, or one weaker than N=2^17 / r=8
  (or salt < 16 bytes), disables the console (503).
- Verification always runs scrypt (a non-string, empty or > 1 KB candidate is hashed as "" and
  then refused), NFC-normalises the input, and compares with `crypto.timingSafeEqual`.
- The same check is the step-up password on Approve, counted against the same Blobs lockout as
  login (5 per 15 min per IP, IPv6 per /64; 100 verifications/hour site-wide).
- The session secret is a separate env var, `CONSOLE_SESSION_SECRET` (≥ 32 chars); the cookie is
  `__Host-manna_console`, 2 h. Changing the password does not revoke sessions; rotating the
  session secret does.
