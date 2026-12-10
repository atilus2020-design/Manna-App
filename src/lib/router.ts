// Tiny History-API router (no dependency). Paths: /scan (and /), /history, /compare, /settings,
// /product/:code, /product/:code/recipe, /console (admin Agent Console: lazy chunk, not in the tab bar).
import { useEffect, useState } from "preact/hooks";

export type Route =
  | { name: "scan" }
  | { name: "history" }
  | { name: "compare" }
  | { name: "settings" }
  | { name: "product"; code: string }
  | { name: "recipe"; code: string }
  | { name: "console" }
  | { name: "unknown" };

export type TabName = "scan" | "history" | "compare" | "settings";
export const TAB_PATH: Record<TabName, string> = { scan: "/scan", history: "/history", compare: "/compare", settings: "/settings" };

function decodeCode(raw: string, name: "product" | "recipe"): Route {
  try {
    const code = decodeURIComponent(raw);
    if (code.length > 32) return { name: "unknown" };
    return { name, code };
  } catch {
    return { name: "unknown" };
  }
}

export function parseRoute(path: string): Route {
  const p = path.replace(/[?#].*$/, "").replace(/\/+$/, "") || "/";
  if (p === "/" || p === "/scan") return { name: "scan" };
  if (p === "/history") return { name: "history" };
  if (p === "/compare") return { name: "compare" };
  if (p === "/settings") return { name: "settings" };
  if (p === "/console") return { name: "console" };
  let m = /^\/product\/([^/]+)$/.exec(p);
  if (m) return decodeCode(m[1], "product");
  m = /^\/product\/([^/]+)\/recipe$/.exec(p);
  if (m) return decodeCode(m[1], "recipe");
  return { name: "unknown" };
}

export const productPath = (code: string) => `/product/${encodeURIComponent(code)}`;
export const recipePath = (code: string) => `${productPath(code)}/recipe`;

const CHANGE = "manna:navigate";
let depth = 0; // how many in-app entries sit behind this one (so Back can stay in the app)
let lastTab: TabName = "scan";

const currentPath = () => (typeof location === "undefined" ? "/" : location.pathname + location.search);

function noteTab(path: string) {
  const r = parseRoute(path);
  if (r.name === "scan" || r.name === "history" || r.name === "compare" || r.name === "settings") lastTab = r.name;
}
noteTab(currentPath());

export function navigate(to: string, opts: { replace?: boolean } = {}): void {
  if (to === currentPath()) {
    window.dispatchEvent(new Event(CHANGE));
    return;
  }
  if (opts.replace) history.replaceState({ d: depth }, "", to);
  else {
    depth += 1;
    history.pushState({ d: depth }, "", to);
  }
  noteTab(to);
  window.dispatchEvent(new Event(CHANGE));
}

/** Back inside the app when possible, else go to the fallback. */
export function goBack(fallback: string = TAB_PATH[lastTab]): void {
  if (depth > 0) history.back();
  else navigate(fallback, { replace: true });
}

export const previousTab = (): TabName => lastTab;

export function useRoute(): { route: Route; path: string } {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    const on = () => {
      const st = history.state as { d?: number } | null;
      depth = st?.d ?? 0;
      noteTab(currentPath());
      setPath(currentPath());
    };
    window.addEventListener("popstate", on);
    window.addEventListener(CHANGE, on);
    return () => {
      window.removeEventListener("popstate", on);
      window.removeEventListener(CHANGE, on);
    };
  }, []);
  return { route: parseRoute(path), path };
}

/** onClick for in-app anchors: plain left-click navigates without a reload. */
export function linkClick(to: string) {
  return (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(to);
  };
}
