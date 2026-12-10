import { vi } from "vitest";
import ham from "../fixtures/off/ham-e250-3095758914010.json";
import nutella from "../fixtures/off/nutella-3017624010701.json";
const { sanitizeProduct } = await vi.importActual<typeof import("../../src/lib/off-client")>("../../src/lib/off-client");

export const HAM = sanitizeProduct((ham as any).product, "3095758914010");
export const NUTELLA = sanitizeProduct((nutella as any).product, "3017624010701");

export function resultFor(code: string) {
  const p = code === HAM.code ? HAM : code === NUTELLA.code ? NUTELLA : null;
  return p
    ? { status: "found" as const, product: p, fetchedAt: Date.now(), fromCache: false }
    : { status: "not_found" as const, code, fetchedAt: Date.now(), fromCache: false };
}

export const offMock = () => ({
  getProduct: vi.fn(async (code: string) => resultFor(code)),
  searchAlternatives: vi.fn(async () => []),
});

/** Words that must never appear in product views (regulator names excepted). */
export const SAFE_RE = /\bsafe(ly|ty)?\b/i;
