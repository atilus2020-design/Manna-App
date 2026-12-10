import { describe, expect, it } from "vitest";
import { checkWritePath, containsInvisible } from "../../netlify/functions/_lib/allowlist.mts";

describe("allow-list follow-ups from security re-review of 5b959c8", () => {
  it("the console's shared UI module is not agent-writable", () => {
    expect(checkWritePath("src/components/parts.tsx").ok).toBe(false);
    expect(checkWritePath("SRC/Components/Parts.tsx").ok).toBe(false);
    expect(checkWritePath("src/components/Shell.tsx").ok).toBe(true);
  });
  it.each(["­", "؜", "⁠", "⁡", "⁤", "﻿"])("rejects invisible U+%s", (ch) => {
    expect(containsInvisible(`const a = 1;${ch}const b = 2;`)).toBe(true);
  });
  it("ordinary text is fine", () => {
    expect(containsInvisible("café — naïve 👍 مرحبا")).toBe(false);
  });
});
