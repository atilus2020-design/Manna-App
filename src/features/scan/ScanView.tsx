import { useEffect, useRef, useState } from "preact/hooks";
import { IconCameraOff, IconKeypad, IconScan, IconTorch, IconChevronRight } from "../../components/icons";
import { ManualEntry } from "../../components/ManualEntry";
import { ProductImage } from "../../components/Shell";
import { StateMessage, ViewHeading, VerdictCompact } from "../../components/parts";
import { TEXT, productName } from "../../lib/copy";
import { isIos } from "../../lib/pwa";
import { allergyVerdict } from "../../lib/scoring";
import { navigate, linkClick, productPath } from "../../lib/router";
import { productFromEntry, setSetupOpen, useStore } from "../../lib/store";
import { normalizeBarcode } from "../../lib/off-client";

type Cam = "idle" | "prompt" | "loading" | "starting" | "live" | "denied" | "none";

const cameraPossible = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

function deniedBody(): string {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (isIos()) return TEXT.scan.deniedIos;
  if (/Android/i.test(ua)) return TEXT.scan.deniedAndroid;
  return TEXT.scan.deniedOther;
}

export function ScanView() {
  const store = useStore();
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cam, setCam] = useState<Cam>(cameraPossible() ? "idle" : "none");
  const [camOn, setCamOn] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [torch, setTorch] = useState<{ can: boolean; on: boolean }>({ can: false, on: false });
  const setupBlocking = !store.setupDone;

  // Open the setup sheet on first launch; the camera waits until it is closed.
  useEffect(() => {
    if (setupBlocking) setSetupOpen(true);
  }, [setupBlocking]);

  // Auto-start only when permission is already granted; otherwise ask with one tap.
  useEffect(() => {
    if (setupBlocking || cam !== "idle") return;
    let cancelled = false;
    const q = (navigator as Navigator & { permissions?: Permissions }).permissions?.query?.({ name: "camera" as PermissionName });
    if (!q) return setCam("prompt");
    q.then((s) => {
      if (cancelled) return;
      if (s.state === "granted") {
        setCam("loading");
        setCamOn(true);
      } else if (s.state === "denied") setCam("denied");
      else setCam("prompt");
    }).catch(() => !cancelled && setCam("prompt"));
    return () => { cancelled = true; };
  }, [setupBlocking, cam]);

  useEffect(() => {
    if (!camOn) return;
    let stopped = false;
    let handle: { stop(): void } | null = null;
    (async () => {
      const { startScanner } = await import("../../lib/scanner");
      if (stopped || !videoRef.current) return;
      setCam("starting");
      handle = startScanner(
        videoRef.current,
        (code) => {
          setAnnounce(TEXT.scan.found(code));
          navigator.vibrate?.(30);
          navigate(productPath(normalizeBarcode(code)));
        },
        {
          onStart: () => {
            if (stopped) return;
            setCam("live");
            const track = (videoRef.current?.srcObject as MediaStream | null)?.getVideoTracks?.()[0];
            const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean };
            setTorch({ can: !!caps.torch, on: false });
          },
          onError: (e) => {
            if (stopped) return;
            setCamOn(false);
            setCam(e.code === "permission_denied" ? "denied" : "none");
          },
        },
      );
    })().catch(() => {
      if (!stopped) { setCamOn(false); setCam("none"); }
    });
    return () => {
      stopped = true;
      handle?.stop();
    };
  }, [camOn]);

  const focusInput = () => inputRef.current?.focus();
  const startCam = () => { setCam("loading"); setCamOn(true); };
  const toggleTorch = async () => {
    const track = (videoRef.current?.srcObject as MediaStream | null)?.getVideoTracks?.()[0];
    const next = !torch.on;
    try {
      await track?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorch({ can: true, on: next });
    } catch { /* torch not available */ }
  };

  const recent = store.history.slice(0, 3);
  const showVideo = cam === "loading" || cam === "starting" || cam === "live";

  return (
    <div class="stack-lg">
      <ViewHeading title={TEXT.scan.h1} focus={!setupBlocking} class="h1" />
      <div class="visually-hidden" aria-live="polite" role="status">{announce}</div>

      {showVideo ? (
        <div class="scanner" role="img" aria-label={TEXT.scan.cameraLabel}>
          <video ref={videoRef} playsInline muted autoplay aria-hidden="true" />
          <div class="scanner-frame" />
          <div class="scanner-caption">
            {cam === "loading" ? TEXT.scan.loadingScanner : cam === "starting" ? TEXT.scan.starting : TEXT.scan.caption}
          </div>
          {torch.can ? (
            <button type="button" class="btn btn-glass" aria-pressed={torch.on} aria-label={TEXT.scan.torch} onClick={toggleTorch} style={{ position: "absolute", top: "0.75rem", right: "0.75rem" }}>
              <IconTorch />
            </button>
          ) : null}
        </div>
      ) : null}

      {cam === "prompt" || cam === "idle" ? (
        <StateMessage
          icon={<IconScan />}
          heading={TEXT.scan.promptHeading}
          body={TEXT.scan.promptBody}
          actions={
            <>
              <button type="button" class="btn btn-primary btn-block" onClick={startCam} disabled={setupBlocking}>{TEXT.scan.turnOn}</button>
              <button type="button" class="btn btn-secondary btn-block" onClick={focusInput}>{TEXT.scan.typeInstead}</button>
            </>
          }
        />
      ) : null}

      {cam === "denied" ? (
        <StateMessage
          role="alert"
          icon={<IconCameraOff />}
          heading={TEXT.scan.deniedHeading}
          body={deniedBody()}
          actions={
            <>
              <button type="button" class="btn btn-primary btn-block" onClick={focusInput}>{TEXT.scan.typeInstead}</button>
              <button type="button" class="btn btn-secondary btn-block" onClick={startCam}>{TEXT.tryAgain}</button>
            </>
          }
        />
      ) : null}

      {cam === "none" ? (
        <StateMessage
          icon={<IconKeypad />}
          heading={TEXT.scan.noCameraHeading}
          body={cameraPossible() ? TEXT.scan.noCameraBody : TEXT.scan.noCameraBody}
          actions={<button type="button" class="btn btn-primary btn-block" onClick={focusInput}>{TEXT.scan.typeBarcode}</button>}
        />
      ) : null}

      <ManualEntry inputRef={inputRef} onSubmit={(code) => { setAnnounce(TEXT.scan.found(code)); navigate(productPath(code)); }} />

      {recent.length ? (
        <section class="stack-sm" aria-labelledby="recent-h">
          <h2 id="recent-h" class="h2">{TEXT.scan.recent}</h2>
          <ul class="list-grouped">
            {recent.map((e) => (
              <li key={e.code}>
                <a class="list-row" href={productPath(e.code)} onClick={linkClick(productPath(e.code))}>
                  <ProductImage src={e.image} />
                  <span class="stack-sm grow" style={{ minWidth: 0 }}>
                    <strong>{productName({ product_name: e.name })}</strong>
                    <VerdictCompact verdict={allergyVerdict(productFromEntry(e), store.profile)} />
                  </span>
                  <IconChevronRight class="chevron" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
