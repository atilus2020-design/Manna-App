import { useEffect, useState } from "preact/hooks";
import { IconClock, IconCompare, IconHistory, IconInfo, IconScan, IconSettings, IconWifiOff, IconChevronRight } from "./icons";
import { TEXT } from "../lib/copy";
import { linkClick, TAB_PATH, navigate, type TabName } from "../lib/router";
import { dismissInstall, useStore } from "../lib/store";
import {
  applyUpdate, canPromptInstall, dismissIosInstallHint, onInstallAvailabilityChange, onUpdateAvailable,
  promptInstall, shouldShowIosInstallHint,
} from "../lib/pwa";
import { subscribeWaiting, isWaitingForOff } from "../lib/rate-limiter";
import type { OffProduct } from "../types";
import { productName } from "../lib/copy";

const TAB_ICON = { scan: IconScan, history: IconHistory, compare: IconCompare, settings: IconSettings } as const;
const TABS: TabName[] = ["scan", "history", "compare", "settings"];

export function TabBar({ active }: { active: TabName | null }) {
  const { compare } = useStore();
  return (
    <nav class="tabbar glass" aria-label={TEXT.mainNav}>
      <ul>
        {TABS.map((t) => {
          const I = TAB_ICON[t];
          const count = t === "compare" ? compare.length : 0;
          return (
            <li key={t}>
              <a
                href={TAB_PATH[t]}
                aria-current={active === t ? "page" : undefined}
                aria-label={count ? `${TEXT.tabs.compare}, ${count} ${count === 1 ? "product" : "products"}` : undefined}
                onClick={(e) => {
                  if (active === t) {
                    e.preventDefault();
                    window.scrollTo(0, 0);
                    return;
                  }
                  linkClick(TAB_PATH[t])(e);
                }}
              >
                <I />
                <span>{TEXT.tabs[t]}</span>
                {count ? <span class="tabbar-count" aria-hidden="true">{count}</span> : null}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Offline, "waiting politely", update and install banners. None of them takes focus. */
export function Banners() {
  const store = useStore();
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine !== false);
  const [backOnline, setBackOnline] = useState(false);
  const [waiting, setWaiting] = useState(isWaitingForOff());
  const [update, setUpdate] = useState(false);
  const [, bump] = useState(0);
  const [iosDismissed, setIosDismissed] = useState(false);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = () => setOnline(false);
    const on = () => {
      setOnline(true);
      setBackOnline(true);
      clearTimeout(t);
      t = setTimeout(() => setBackOnline(false), 3000);
    };
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => {
      clearTimeout(t);
      window.removeEventListener("offline", off);
      window.removeEventListener("online", on);
    };
  }, []);
  useEffect(() => subscribeWaiting(setWaiting), []);
  useEffect(() => onUpdateAvailable(() => setUpdate(true)), []);
  useEffect(() => onInstallAvailabilityChange(() => bump((n) => n + 1)), []);

  const showAndroid = store.firstScanDone && !store.installDismissed && canPromptInstall();
  const showIos = store.firstScanDone && !iosDismissed && !showAndroid && shouldShowIosInstallHint();

  return (
    <>
      <div class="banner-top stack-sm">
        {!online ? (
          <div class="banner" role="status">
            <IconWifiOff />
            <span>{TEXT.banner.offline}</span>
          </div>
        ) : backOnline ? (
          <div class="banner" role="status">
            <IconInfo />
            <span>{TEXT.banner.online}</span>
          </div>
        ) : null}
        {waiting ? (
          <div class="banner" role="status">
            <IconClock />
            <span>{TEXT.banner.waiting}</span>
          </div>
        ) : null}
      </div>
      <div class="banner-dock stack-sm">
        {update ? (
          <div class="banner" role="status">
            <span class="grow">{TEXT.banner.update}</span>
            <button type="button" class="btn btn-primary" onClick={() => void applyUpdate()}>{TEXT.banner.reload}</button>
          </div>
        ) : null}
        {showAndroid ? (
          <div class="banner" role="status">
            <span class="grow">{TEXT.banner.installAndroid}</span>
            <button type="button" class="btn btn-primary" onClick={() => void promptInstall().then(() => dismissInstall())}>{TEXT.banner.install}</button>
            <button type="button" class="btn btn-secondary" onClick={dismissInstall}>{TEXT.banner.notNow}</button>
          </div>
        ) : null}
        {showIos ? (
          <div class="banner" role="status">
            <span class="grow">{TEXT.banner.installIos}</span>
            <button type="button" class="btn btn-secondary" onClick={() => { dismissIosInstallHint(); setIosDismissed(true); }}>{TEXT.banner.gotIt}</button>
          </div>
        ) : null}
      </div>
    </>
  );
}

export function ProductImage({ src, size = "3rem" }: { src?: string; size?: string }) {
  return src ? (
    <img class="product-thumb" src={src} alt="" width="48" height="48" loading="lazy" crossOrigin="anonymous" style={{ width: size, height: size }} />
  ) : (
    <span class="product-thumb" aria-hidden="true" style={{ width: size, height: size }} />
  );
}

/** Tappable product row/card (alternatives). */
export function ProductCard({ product, to, children }: { product: OffProduct; to: string; children?: preact.ComponentChildren }) {
  return (
    <a class="card list-row" href={to} onClick={linkClick(to)}>
      <ProductImage src={product.image_front_small_url} />
      <span class="stack-sm grow" style={{ minWidth: 0 }}>
        <strong>{productName(product)}</strong>
        {product.brands ? <span class="text-sm text-secondary">{product.brands.split(",")[0]}</span> : null}
        {children}
      </span>
      <IconChevronRight class="chevron" />
    </a>
  );
}

export { navigate };
