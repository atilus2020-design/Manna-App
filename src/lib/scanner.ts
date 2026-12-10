// Camera + barcode decoding layer (no UI). Owner: mobile-pwa-expert. See docs/03 §3.
//
// - Native `BarcodeDetector` when it supports EAN-13 (Chrome/Android).
// - Otherwise the `barcode-detector` zxing-wasm ponyfill, loaded lazily so neither the JS
//   nor the ~0.9 MB .wasm lands in the main bundle. The .wasm is served from our own origin
//   (CSP `connect-src 'self'`), not the package's default jsDelivr URL.

export type ScanFormat = "ean_13" | "ean_8" | "upc_a" | "upc_e";
export const SCAN_FORMATS: readonly ScanFormat[] = ["ean_13", "ean_8", "upc_a", "upc_e"];

export type ScannerErrorCode = "permission_denied" | "no_camera" | "unsupported";

export class ScannerError extends Error {
  readonly code: ScannerErrorCode;
  constructor(code: ScannerErrorCode, message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = "ScannerError";
    this.code = code;
    if (options?.cause !== undefined) (this as { cause?: unknown }).cause = options.cause;
  }
}

/** Minimal shape shared by the native API and the ponyfill. */
export interface Detector {
  detect(source: CanvasImageSource | ImageBitmapSource): Promise<Array<{ rawValue: string; format: string }>>;
}

export interface DetectorInfo {
  detector: Detector;
  kind: "native" | "wasm";
}

export interface ScannerOptions {
  /** Target decode rate. Default 12. */
  fps?: number;
  /** Ignore the same code for this long after emitting it. Default 3000 ms. */
  debounceMs?: number;
  /** Reject codes whose GTIN check digit is wrong (filters misreads). Default true. */
  validateChecksum?: boolean;
  /** Called with a ScannerError when the camera/decoder fails (also rejects `ready`). */
  onError?: (err: ScannerError) => void;
  /** Called when the camera actually starts (and again after a visibility restart). */
  onStart?: (info: { kind: DetectorInfo["kind"] }) => void;
  /** Test seam / advanced: provide a detector instead of auto-selecting one. */
  resolveDetector?: () => Promise<DetectorInfo>;
}

export interface ScannerHandle {
  /** Stops the camera, the decode loop and all listeners. Idempotent. */
  stop(): void;
  /** Resolves once the first camera stream is playing; rejects with ScannerError. */
  ready: Promise<void>;
}

// ---------------------------------------------------------------------------
// Feature detection

export function isCameraSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === "function";
}

interface NativeBarcodeDetectorCtor {
  new (opts?: { formats?: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
}

function getNativeCtor(): NativeBarcodeDetectorCtor | undefined {
  return (globalThis as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor }).BarcodeDetector;
}

/** Lazy-loads the zxing-wasm ponyfill and points it at our self-hosted .wasm. */
export async function loadWasmDetector(formats: readonly ScanFormat[] = SCAN_FORMATS): Promise<Detector> {
  const [mod, wasm] = await Promise.all([
    import("barcode-detector/ponyfill"),
    import("zxing-wasm/reader/zxing_reader.wasm?url"),
  ]);
  const wasmUrl: string = wasm.default;
  // fireImmediately: fetch + compile now (in parallel with the camera permission prompt) so a
  // failed .wasm download surfaces as "unsupported" instead of silently failing every frame.
  await mod.prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl : prefix + path),
    },
    fireImmediately: true,
  });
  return new mod.BarcodeDetector({ formats: [...formats] }) as unknown as Detector;
}

export interface ResolveDeps {
  getNative?: () => NativeBarcodeDetectorCtor | undefined;
  loadWasm?: (formats: readonly ScanFormat[]) => Promise<Detector>;
}

/** Native BarcodeDetector if it supports EAN-13, else the WASM ponyfill. */
export async function resolveDetector(deps: ResolveDeps = {}): Promise<DetectorInfo> {
  const getNative = deps.getNative ?? getNativeCtor;
  const loadWasm = deps.loadWasm ?? loadWasmDetector;
  const Native = getNative();
  if (Native && typeof Native.getSupportedFormats === "function") {
    try {
      const supported = await Native.getSupportedFormats();
      if (supported.includes("ean_13")) {
        const formats = SCAN_FORMATS.filter((f) => supported.includes(f));
        return { detector: new Native({ formats }), kind: "native" };
      }
    } catch {
      // fall through to WASM
    }
  }
  try {
    return { detector: await loadWasm(SCAN_FORMATS), kind: "wasm" };
  } catch (cause) {
    throw new ScannerError("unsupported", "Barcode decoding is not available in this browser.", { cause });
  }
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)

/** Returns a function that says whether `code` should be emitted now. */
export function createDebouncer(ms: number, now: () => number = () => Date.now()) {
  const last = new Map<string, number>();
  return (code: string): boolean => {
    const t = now();
    const prev = last.get(code);
    if (prev !== undefined && t - prev < ms) return false;
    last.set(code, t);
    return true;
  };
}

function gtinCheckOk(digits: string): boolean {
  let sum = 0;
  const body = digits.slice(0, -1);
  for (let i = 0; i < body.length; i++) {
    const d = body.charCodeAt(body.length - 1 - i) - 48;
    sum += i % 2 === 0 ? d * 3 : d;
  }
  return (10 - (sum % 10)) % 10 === digits.charCodeAt(digits.length - 1) - 48;
}

/** Expands an 8-digit UPC-E (number system + 6 digits + check) to 12-digit UPC-A. */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const ns = code[0], d = code.slice(1, 7), c = code[7];
  const last = d[5];
  let body: string;
  if (last <= "2") body = d[0] + d[1] + last + "0000" + d[2] + d[3] + d[4];
  else if (last === "3") body = d[0] + d[1] + d[2] + "00000" + d[3] + d[4];
  else if (last === "4") body = d[0] + d[1] + d[2] + d[3] + "00000" + d[4];
  else body = d.slice(0, 5) + "0000" + last;
  return ns + body + c;
}

/** Validates the check digit of an EAN-8/EAN-13/UPC-A/UPC-E value. */
export function isValidRetailCode(code: string, format?: string): boolean {
  if (!/^\d+$/.test(code)) return false;
  if (format === "upc_e" && code.length === 8) {
    const a = expandUpcE(code);
    return a !== null && gtinCheckOk(a);
  }
  if (code.length === 8 || code.length === 12 || code.length === 13) return gtinCheckOk(code);
  // Some decoders report UPC-E as 6 digits: no check digit to verify.
  return format === "upc_e" && code.length === 6;
}

function mapGetUserMediaError(err: unknown): ScannerError {
  const name = (err as { name?: string } | null)?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") {
    return new ScannerError("permission_denied", "Camera permission was denied.", { cause: err });
  }
  if (name === "NotFoundError" || name === "OverconstrainedError" || name === "DevicesNotFoundError") {
    return new ScannerError("no_camera", "No suitable camera was found.", { cause: err });
  }
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") {
    return new ScannerError("no_camera", "The camera is unavailable (it may be in use by another app).", { cause: err });
  }
  if (name === "TypeError" || name === "NotSupportedError") {
    return new ScannerError("unsupported", "Camera access is not supported here (HTTPS is required).", { cause: err });
  }
  return new ScannerError("no_camera", "Could not start the camera.", { cause: err });
}

// ---------------------------------------------------------------------------
// Scanner

export function startScanner(
  video: HTMLVideoElement,
  onCode: (code: string) => void,
  opts: ScannerOptions = {},
): ScannerHandle {
  const fps = Math.max(1, Math.min(30, opts.fps ?? 12));
  const interval = 1000 / fps;
  const shouldEmit = createDebouncer(opts.debounceMs ?? 3000);
  const validate = opts.validateChecksum ?? true;

  let stopped = false;
  let stream: MediaStream | null = null;
  let info: DetectorInfo | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let busy = false;
  let starting: Promise<void> | null = null;

  // iOS requires inline, muted playback to autoplay a camera stream.
  video.setAttribute("playsinline", "");
  video.setAttribute("muted", "");
  video.playsInline = true;
  video.muted = true;
  video.autoplay = true;

  const fail = (err: unknown): ScannerError => {
    const e = err instanceof ScannerError ? err : mapGetUserMediaError(err);
    opts.onError?.(e);
    return e;
  };

  const releaseCamera = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (stream) for (const t of stream.getTracks()) t.stop();
    stream = null;
    try {
      video.pause();
    } catch {
      /* jsdom / already paused */
    }
    video.srcObject = null;
  };

  const tick = async () => {
    timer = null;
    if (stopped || !stream || !info) return;
    const started = Date.now();
    if (!busy && video.readyState >= 2 /* HAVE_CURRENT_DATA */) {
      busy = true;
      try {
        const results = await info.detector.detect(video);
        for (const r of results) {
          const code = r.rawValue?.trim();
          if (!code || stopped) continue;
          if (validate && !isValidRetailCode(code, r.format)) continue;
          if (shouldEmit(code)) onCode(code);
        }
      } catch {
        // A single failed frame (e.g. video not ready) is not fatal.
      } finally {
        busy = false;
      }
    }
    if (!stopped && stream) {
      timer = setTimeout(tick, Math.max(0, interval - (Date.now() - started)));
    }
  };

  const startCamera = async (): Promise<void> => {
    if (!isCameraSupported()) throw new ScannerError("unsupported", "Camera access is not supported in this browser.");
    // Resolve the decoder and the camera in parallel: WASM compiles while permission is asked.
    const detectorP = info ? Promise.resolve(info) : (opts.resolveDetector ?? resolveDetector)();
    let s: MediaStream;
    try {
      s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
    } catch (err) {
      detectorP.catch(() => {});
      throw mapGetUserMediaError(err);
    }
    if (stopped || document.visibilityState === "hidden") {
      for (const t of s.getTracks()) t.stop();
      return;
    }
    try {
      info = await detectorP;
    } catch (err) {
      for (const t of s.getTracks()) t.stop();
      throw err instanceof ScannerError ? err : new ScannerError("unsupported", "Barcode decoding is unavailable.", { cause: err });
    }
    if (stopped) {
      for (const t of s.getTracks()) t.stop();
      return;
    }
    stream = s;
    video.srcObject = s;
    try {
      await video.play();
    } catch {
      // play() may reject if interrupted; frames still flow once the element plays.
    }
    opts.onStart?.({ kind: info.kind });
    if (timer === null) timer = setTimeout(tick, 0);
  };

  const start = () => {
    starting = startCamera().finally(() => {
      starting = null;
    });
    return starting;
  };

  const onVisibility = () => {
    if (stopped) return;
    if (document.visibilityState === "hidden") {
      releaseCamera();
    } else if (!stream && !starting) {
      start().catch(fail);
    }
  };
  document.addEventListener("visibilitychange", onVisibility);

  const ready = start().catch((err) => {
    throw fail(err);
  });
  // Callers that only use onError shouldn't see an unhandled rejection.
  ready.catch(() => {});

  return {
    ready,
    stop() {
      if (stopped) return;
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibility);
      releaseCamera();
    },
  };
}
