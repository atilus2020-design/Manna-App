// Welcome screen shown on launch before the scanner (owner: Wren for flow, Sable for visuals).
// The camera is not touched until the user continues. Tap anywhere, or use the Continue button.
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { TEXT } from "../../lib/copy";

function SunMark() {
  const rays = [0, 45, 90, 135, 180, 225, 270, 315];
  return (
    <svg class="intro-sun" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <circle cx="60" cy="60" r="22" fill="none" stroke="currentColor" stroke-width="3" />
      <circle cx="60" cy="60" r="10" fill="currentColor" opacity="0.35" />
      {rays.map((deg) => (
        <line key={deg} x1="60" y1="20" x2="60" y2="30" stroke="currentColor" stroke-width="3" stroke-linecap="round" transform={`rotate(${deg} 60 60)`} />
      ))}
    </svg>
  );
}

export function IntroView({ onContinue }: { onContinue: () => void }) {
  const done = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    onContinue();
  };

  useEffect(() => {
    document.title = TEXT.appName;
  }, []);
  // Same pattern as every view: focus the h1 on arrival (no visible ring); Continue is the next tab stop.
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  return (
    <main id="main" class="intro" onClick={finish}>
      <div class="intro-inner">
        <SunMark />
        <h1 ref={heading} class="intro-title" tabIndex={-1} data-view-h1>{TEXT.appName}</h1>
        <p class="intro-tagline">{TEXT.intro.tagline}</p>
        <ul class="intro-points">
          {TEXT.intro.points.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <figure class="intro-verse">
          <blockquote>{TEXT.intro.verse}</blockquote>
          <figcaption>{TEXT.intro.verseRef}</figcaption>
        </figure>
      </div>
      <div class="intro-actions">
        <button type="button" class="btn btn-primary btn-block" onClick={(e) => { e.stopPropagation(); finish(); }}>
          {TEXT.intro.continue}
        </button>
        <p class="intro-hint" aria-hidden="true">{TEXT.intro.tapHint}</p>
      </div>
    </main>
  );
}
