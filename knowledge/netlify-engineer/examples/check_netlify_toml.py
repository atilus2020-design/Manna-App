"""Structural checks for a Manna netlify.toml, using Python's stdlib TOML parser (tomllib, 3.11+).

No TOML parser exists in the repo's node_modules, so this uses `python3 -I` (isolated mode).
Rules encode facts from the Netlify docs (see ../docs) plus Manna policy (security-expert):

  - file parses as TOML
  - [[headers]] entries have `for` starting with "/" and a string->string `values` table
  - no header Netlify ignores/overrides (Set-Cookie, Location, Content-Length, ...)
  - "/*" sets CSP with object-src 'none', base-uri, frame-ancestors, no 'unsafe-eval' (wasm-unsafe-eval ok)
  - HSTS max-age >= 31536000 (1 year)
  - X-Content-Type-Options: nosniff
  - an /api/* rule with status 404 exists and comes BEFORE any "/*" catch-all (first match wins)
  - no function rate limits in TOML (Netlify: "rate limits for functions cannot be defined in netlify.toml")
  - no secret-looking keys in [build.environment] / [context.*.environment] (secrets belong in the UI as secret env vars)

Usage: python3 -I check_netlify_toml.py <netlify.toml> [...]
"""
import re
import sys
import tomllib

IGNORED = {"accept-ranges", "age", "allow", "alt-svc", "connection", "content-encoding", "content-length",
           "content-range", "date", "location", "server", "set-cookie", "trailer", "transfer-encoding", "upgrade"}
SECRETISH = re.compile(r"(KEY|TOKEN|SECRET|PASSWORD|HASH)$", re.I)


def check(path: str) -> list[tuple[str, bool, str]]:
    out: list[tuple[str, bool, str]] = []
    try:
        with open(path, "rb") as f:
            cfg = tomllib.load(f)
    except tomllib.TOMLDecodeError as e:
        return [("parses as TOML", False, str(e))]
    out.append(("parses as TOML", True, ""))

    headers = cfg.get("headers", [])
    shape_ok = isinstance(headers, list) and all(
        isinstance(h, dict) and isinstance(h.get("for"), str) and h["for"].startswith("/")
        and isinstance(h.get("values"), dict) and all(isinstance(v, str) for v in h["values"].values())
        for h in headers)
    out.append(("[[headers]] shape (for + string values)", shape_ok, f"{len(headers)} rules"))

    bad = [f"{h['for']}:{k}" for h in headers for k in h.get("values", {}) if k.lower() in IGNORED]
    out.append(("no headers Netlify ignores", not bad, ", ".join(bad)))

    root = {k.lower(): v for h in headers if h.get("for") == "/*" for k, v in h["values"].items()}
    csp = root.get("content-security-policy", "")
    directives = {d.strip().split(" ")[0]: d.strip() for d in csp.split(";") if d.strip()}
    out.append(("CSP on /*", bool(csp), f"{len(directives)} directives"))
    out.append(("CSP object-src 'none'", directives.get("object-src") == "object-src 'none'", directives.get("object-src", "missing")))
    out.append(("CSP frame-ancestors set", "frame-ancestors" in directives, directives.get("frame-ancestors", "missing")))
    out.append(("CSP base-uri set", "base-uri" in directives, directives.get("base-uri", "missing")))
    out.append(("CSP has no 'unsafe-eval'", "'unsafe-eval'" not in csp, ""))
    m = re.search(r"max-age=(\d+)", root.get("strict-transport-security", ""))
    out.append(("HSTS max-age >= 1 year", bool(m) and int(m.group(1)) >= 31536000, m.group(0) if m else "missing"))
    out.append(("nosniff on /*", root.get("x-content-type-options", "").lower() == "nosniff", ""))

    redirects = cfg.get("redirects", [])
    froms = [r.get("from") for r in redirects]
    api_idx = next((i for i, r in enumerate(redirects) if r.get("from") == "/api/*" and r.get("status") == 404), None)
    catch_idx = next((i for i, r in enumerate(redirects) if r.get("from") == "/*"), None)
    out.append(("/api/* -> 404 rule exists", api_idx is not None, str(froms)))
    out.append(("/api/* 404 precedes /* catch-all", api_idx is not None and (catch_idx is None or api_idx < catch_idx),
                f"api@{api_idx} catch-all@{catch_idx}"))

    fn = cfg.get("functions", {})
    has_rl = any(isinstance(v, dict) and ("rateLimit" in v or "rate_limit" in v) for v in fn.values()) or "rateLimit" in fn
    out.append(("no function rateLimit in TOML (must be in code)", not has_rl, ""))

    envs = [("build.environment", cfg.get("build", {}).get("environment", {}))]
    envs += [(f"context.{c}.environment", v.get("environment", {})) for c, v in cfg.get("context", {}).items() if isinstance(v, dict)]
    leaked = [f"{where}.{k}" for where, env in envs for k in env if SECRETISH.search(k)]
    out.append(("no secret-looking env keys in TOML", not leaked, ", ".join(leaked)))
    return out


if __name__ == "__main__":
    failed = 0
    for p in sys.argv[1:]:
        print(f"== {p}")
        for name, ok, note in check(p):
            failed += not ok
            print(f"{'PASS' if ok else 'FAIL'}  {name}{'  (' + note + ')' if note else ''}")
    print(f"\n{'all checks passed' if failed == 0 else f'{failed} check(s) failed'}")
    sys.exit(1 if failed else 0)
