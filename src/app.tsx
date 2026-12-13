import { useEffect, useState } from "preact/hooks";
import type { ComponentType } from "preact";
import { Banners, TabBar } from "./components/Shell";
import { StateMessage, ViewHeading } from "./components/parts";
import { IconHelpCircle } from "./components/icons";
import { SetupSheet } from "./features/allergy/SetupSheet";
import { HistoryView } from "./features/history/HistoryView";
import { IntroView } from "./features/intro/IntroView";
import { introSeen, markIntroSeen } from "./lib/intro";
import { ResultView } from "./features/result/ResultView";
import { ScanView } from "./features/scan/ScanView";
import { SettingsView } from "./features/settings/SettingsView";
import { TEXT } from "./lib/copy";
import { TAB_PATH, navigate, useRoute } from "./lib/router";

/** Loads a route chunk on demand (Compare, Recipe). */
function Lazy<P extends object>({ load, ...props }: { load: () => Promise<ComponentType<P>> } & P) {
  const [C, setC] = useState<ComponentType<P> | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    load().then((c) => setC(() => c)).catch(() => setFailed(true));
  }, [load]);
  if (failed) return <StateMessage icon={<IconHelpCircle />} heading={TEXT.result.networkH} body={TEXT.result.networkBody} actions={<button type="button" class="btn btn-primary" onClick={() => location.reload()}>{TEXT.tryAgain}</button>} />;
  return C ? <C {...(props as P)} /> : <p role="status" class="text-secondary">{TEXT.compare.loading}</p>;
}
const loadCompare = () => import("./features/compare/CompareView").then((m) => m.CompareView as ComponentType<{}>);
// Admin-only Agent Console (docs/05): its own lazy chunk, excluded from SW precache, no tab bar.
const loadConsole = () => import("./console/ConsoleApp").then((m) => m.ConsoleApp as ComponentType<{}>);
const loadRecipe = () => import("./features/alternatives/RecipeView").then((m) => m.RecipeView as ComponentType<{ code: string }>);

export function App() {
  const { route, path } = useRoute();
  // Welcome screen on launch, only when the app opens on the scanner (deep links skip it).
  const [showIntro, setShowIntro] = useState(() => route.name === "scan" && !introSeen());
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [path]);

  if (showIntro) {
    return (
      <IntroView
        onContinue={() => {
          markIntroSeen();
          setShowIntro(false);
        }}
      />
    );
  }

  if (route.name === "console") {
    return (
      <main id="main" class="app-main console-main">
        <Lazy load={loadConsole} />
      </main>
    );
  }

  let view: preact.ComponentChildren;
  let tab: keyof typeof TAB_PATH | null = null;
  switch (route.name) {
    case "scan": tab = "scan"; view = <ScanView />; break;
    case "history": tab = "history"; view = <HistoryView />; break;
    case "compare": tab = "compare"; view = <Lazy load={loadCompare} />; break;
    case "settings": tab = "settings"; view = <SettingsView />; break;
    case "product": view = <ResultView key={route.code} code={route.code} />; break;
    case "recipe": view = <Lazy key={route.code} load={loadRecipe} code={route.code} />; break;
    default:
      view = (
        <>
          <ViewHeading title={TEXT.result.notFoundH} />
          <StateMessage icon={<IconHelpCircle />} heading={TEXT.result.notFoundH} actions={<button type="button" class="btn btn-primary" onClick={() => navigate(TAB_PATH.scan)}>{TEXT.scanAgain}</button>} />
        </>
      );
  }
  return (
    <>
      <a class="skip-link" href="#main" onClick={(e) => { e.preventDefault(); document.querySelector<HTMLElement>("[data-view-h1]")?.focus(); }}>{TEXT.skipToContent}</a>
      <Banners />
      <main id="main" class="app-main">{view}</main>
      <TabBar active={tab ?? (route.name === "product" || route.name === "recipe" ? null : null)} />
      <SetupSheet />
    </>
  );
}
