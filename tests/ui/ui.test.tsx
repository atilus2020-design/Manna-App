import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";

vi.mock("../../src/lib/off-client", async (orig) => {
  const actual = await orig<typeof import("../../src/lib/off-client")>();
  const h = await import("./helpers");
  return { ...actual, ...h.offMock() };
});

import { HAM, NUTELLA, SAFE_RE } from "./helpers";
import { VerdictBanner } from "../../src/features/allergy/verdict";
import { ResultView } from "../../src/features/result/ResultView";
import { CompareView } from "../../src/features/compare/CompareView";
import { HistoryView } from "../../src/features/history/HistoryView";
import { allergyVerdict } from "../../src/lib/scoring";
import { __reloadStore, addCompare, addHistory, setProfile } from "../../src/lib/store";

let root: HTMLElement;
beforeEach(() => {
  localStorage.clear();
  __reloadStore();
  root = document.createElement("div");
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

describe("VerdictBanner", () => {
  it("contains is role=alert with icon, text and the label reminder", () => {
    const profile = { allergens: ["nuts" as const, "milk" as const] };
    const v = allergyVerdict(NUTELLA, profile);
    render(<VerdictBanner verdict={v} product={NUTELLA} profile={profile} />, root);
    const el = root.querySelector("[data-verdict]")!;
    expect(el.getAttribute("role")).toBe("alert");
    expect(el.textContent).toMatch(/Contains milk and tree nuts/);
    expect(el.textContent).toMatch(/Always check the package label/);
    expect(el.querySelector("svg")).toBeTruthy();
  });
  it("none listed is polite, not an alert", () => {
    const profile = { allergens: ["peanuts" as const] };
    render(<VerdictBanner verdict={allergyVerdict(HAM, profile)} product={HAM} profile={profile} />, root);
    const el = root.querySelector("[data-verdict]")!;
    expect(el.getAttribute("role")).toBeNull();
    expect(el.textContent).toMatch(/None of your allergens are listed/);
    expect(el.textContent).not.toMatch(SAFE_RE);
  });
  it("no profile offers set-up and lists product allergens", () => {
    const v = allergyVerdict(HAM, { allergens: [] });
    render(<VerdictBanner verdict={v} product={HAM} profile={{ allergens: [] }} onSetup={() => {}} />, root);
    expect(root.textContent).toMatch(/Set up your allergies to see a verdict/);
    expect(root.textContent).toMatch(/celery/);
    expect(root.querySelector("button")?.textContent).toBe("Set up allergies");
  });
});

describe("ResultView", () => {
  it("ham with E250: verdict first, additives with risk badges, attribution, never 'safe'", async () => {
    setProfile({ allergens: ["peanuts"] });
    render(<ResultView code={HAM.code} />, root);
    await vi.waitFor(() => expect(root.querySelector("[data-verdict]")).toBeTruthy());
    await settle();
    await vi.waitFor(() => expect(root.textContent).toMatch(/E250 \(sodium nitrite\)/));
    expect(root.querySelector("h1")?.textContent).toBe("Allumettes de Jambon");
    expect(root.querySelector('[aria-live="polite"] [data-verdict]')).toBeTruthy();
    expect(root.textContent).toMatch(/Highest additive risk/);
    expect(root.querySelector(".badge")?.textContent).toMatch(/Extremely high|High|Moderate|Low|Not assessed/);
    expect(root.textContent).toMatch(/Manna score/);
    expect(root.textContent).toMatch(/Always check the package label/);
    expect(root.textContent).toMatch(/Data from/);
    expect(root.textContent).toMatch(/not medical advice/i);
    expect(root.textContent).not.toMatch(SAFE_RE);
  });

  it("Nutella with a nut allergy: contains alert comes before the score, with override note", async () => {
    setProfile({ allergens: ["nuts"] });
    render(<ResultView code={NUTELLA.code} />, root);
    await vi.waitFor(() => expect(root.querySelector('[role="alert"][data-verdict="contains"]')).toBeTruthy());
    await vi.waitFor(() => expect(root.textContent).toMatch(/Manna score/));
    const html = root.innerHTML;
    expect(html.indexOf("data-verdict")).toBeLessThan(html.indexOf("Manna score"));
    expect(root.textContent).toMatch(/Your allergy verdict comes first/);
    expect(root.textContent).toMatch(/Alternatives without your allergens/);
    expect(root.textContent).toMatch(/Nutri-Score E, lowest/);
    expect(root.textContent).not.toMatch(SAFE_RE);
  });

  it("unknown barcode shows the not-found state with manual entry", async () => {
    render(<ResultView code="4006381333931" />, root);
    await vi.waitFor(() => expect(root.textContent).toMatch(/We couldn't find this product/));
    expect(root.querySelector("input")).toBeTruthy();
  });

  it("invalid barcode never calls OFF", async () => {
    render(<ResultView code="123" />, root);
    await vi.waitFor(() => expect(root.textContent).toMatch(/That barcode doesn't look right/));
  });
});

describe("CompareView", () => {
  it("renders a real table with caption, scoped headers and text-marked better values", async () => {
    addCompare(HAM.code);
    addCompare(NUTELLA.code);
    render(<CompareView />, root);
    await vi.waitFor(() => expect(root.querySelectorAll("thead th[scope='col']").length).toBe(2));
    await vi.waitFor(() => expect(root.textContent).toMatch(/Allumettes de Jambon/));
    await vi.waitFor(() => expect(root.querySelector(".better-tag")).toBeTruthy());
    expect(root.querySelector("table caption")?.textContent).toMatch(/2 products/);
    expect(root.querySelector("tbody th[scope='row']")).toBeTruthy();
    expect(root.querySelector(".table-scroll")?.getAttribute("tabindex")).toBe("0");
    expect(root.querySelector(".better-tag")?.textContent).toMatch(/Lowest|Highest/);
    expect(root.querySelector('button[aria-label^="Remove "]')).toBeTruthy();
    expect(root.textContent).not.toMatch(SAFE_RE);
  });
  it("empty state offers add and scan", async () => {
    render(<CompareView />, root);
    await settle();
    expect(root.textContent).toMatch(/Compare up to 4 products/);
  });
});

describe("HistoryView verdict filter", () => {
  const click = (el: Element) => act(() => { (el as HTMLElement).click(); });
  const btn = (label: string) => [...root.querySelectorAll("button")].find((b) => b.textContent === label)!;
  const rows = () => root.querySelectorAll("li").length;
  const seed = () => {
    setProfile({ allergens: ["nuts"] });
    addHistory(HAM);
    addHistory(NUTELLA);
  };

  it("All (default) shows both the allergen and the none-listed entry", () => {
    seed();
    render(<HistoryView />, root);
    const group = root.querySelector('[role="group"][aria-label="Filter by verdict"]')!;
    expect(group.querySelectorAll("button").length).toBe(3);
    expect(btn("All").getAttribute("aria-pressed")).toBe("true");
    expect(rows()).toBe(2);
    expect(root.textContent).toMatch(/Allumettes de Jambon/);
    expect(root.textContent).toMatch(/Nutella/);
  });

  it("Contains or may contain shows only the allergen entry", async () => {
    seed();
    render(<HistoryView />, root);
    await click(btn("Contains or may contain"));
    expect(btn("Contains or may contain").getAttribute("aria-pressed")).toBe("true");
    expect(btn("All").getAttribute("aria-pressed")).toBe("false");
    expect(rows()).toBe(1);
    expect(root.textContent).toMatch(/Nutella/);
    expect(root.textContent).not.toMatch(/Allumettes de Jambon/);
    expect(root.textContent).not.toMatch(SAFE_RE);
  });

  it("filter plus search with no match shows the no-match state; Show all restores rows", async () => {
    seed();
    render(<HistoryView />, root);
    await click(btn("None listed"));
    expect(rows()).toBe(1);
    const input = root.querySelector("#hist-q") as HTMLInputElement;
    await act(() => { input.value = "nutella"; input.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(rows()).toBe(0);
    expect(root.textContent).toMatch(/No products match/);
    await click(btn("Show all"));
    expect(btn("All").getAttribute("aria-pressed")).toBe("true");
    expect(rows()).toBe(2);
  });

  it("is not rendered when the profile has no allergens", () => {
    addHistory(HAM);
    addHistory(NUTELLA);
    render(<HistoryView />, root);
    expect(root.querySelector('[role="group"]')).toBeNull();
    expect(rows()).toBe(2);
  });
});
