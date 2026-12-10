import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ScannerError,
  createDebouncer,
  expandUpcE,
  isCameraSupported,
  isValidRetailCode,
  resolveDetector,
  startScanner,
  type Detector,
  type DetectorInfo,
} from "../src/lib/scanner";

// ---- helpers --------------------------------------------------------------
function fakeStream() {
  const track = { stop: vi.fn(), kind: "video" };
  return { stream: { getTracks: () => [track] } as unknown as MediaStream, track };
}

function fakeVideo(): HTMLVideoElement {
  const v = document.createElement("video");
  Object.defineProperty(v, "readyState", { value: 4, configurable: true });
  v.play = vi.fn().mockResolvedValue(undefined);
  v.pause = vi.fn();
  return v;
}

let visibility: DocumentVisibilityState = "visible";
function setVisibility(state: DocumentVisibilityState) {
  visibility = state;
  document.dispatchEvent(new Event("visibilitychange"));
}

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

let getUserMedia: ReturnType<typeof vi.fn>;

beforeEach(() => {
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  getUserMedia = vi.fn(async () => fakeStream().stream);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
});

afterEach(() => {
  vi.useRealTimers();
  delete (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector;
});

// ---- pure helpers ---------------------------------------------------------
describe("createDebouncer", () => {
  it("suppresses the same code within the window and allows it after", () => {
    let t = 0;
    const ok = createDebouncer(3000, () => t);
    expect(ok("3017620422003")).toBe(true);
    t = 1000;
    expect(ok("3017620422003")).toBe(false);
    t = 2999;
    expect(ok("3017620422003")).toBe(false);
    t = 3000;
    expect(ok("3017620422003")).toBe(true);
  });

  it("does not debounce different codes", () => {
    const ok = createDebouncer(3000, () => 0);
    expect(ok("3017620422003")).toBe(true);
    expect(ok("5449000000996")).toBe(true);
  });
});

describe("isValidRetailCode", () => {
  it("accepts valid EAN-13 / EAN-8 / UPC-A and rejects bad check digits", () => {
    expect(isValidRetailCode("3017620422003")).toBe(true); // EAN-13
    expect(isValidRetailCode("3017620422004")).toBe(false);
    expect(isValidRetailCode("96385074")).toBe(true); // EAN-8
    expect(isValidRetailCode("036000291452")).toBe(true); // UPC-A
    expect(isValidRetailCode("abc")).toBe(false);
  });

  it("validates UPC-E via expansion", () => {
    expect(expandUpcE("04252614")).toBe("042100005264");
    expect(isValidRetailCode("04252614", "upc_e")).toBe(true);
    expect(isValidRetailCode("04252615", "upc_e")).toBe(false);
  });
});

describe("isCameraSupported", () => {
  it("reflects navigator.mediaDevices.getUserMedia", () => {
    expect(isCameraSupported()).toBe(true);
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: undefined });
    expect(isCameraSupported()).toBe(false);
  });
});

// ---- detector selection ---------------------------------------------------
describe("resolveDetector", () => {
  const wasmDetector: Detector = { detect: vi.fn(async () => []) };

  it("uses native BarcodeDetector when it supports ean_13", async () => {
    const ctor = vi.fn();
    class Native {
      constructor(o: unknown) { ctor(o); }
      detect = vi.fn(async () => []);
      static getSupportedFormats = async () => ["qr_code", "ean_13", "ean_8", "upc_a"];
    }
    const loadWasm = vi.fn(async () => wasmDetector);
    const info = await resolveDetector({ getNative: () => Native as never, loadWasm });
    expect(info.kind).toBe("native");
    expect(loadWasm).not.toHaveBeenCalled();
    expect(ctor).toHaveBeenCalledWith({ formats: ["ean_13", "ean_8", "upc_a"] });
  });

  it("falls back to WASM when native lacks ean_13", async () => {
    class Native {
      detect = vi.fn();
      static getSupportedFormats = async () => ["qr_code"];
    }
    const loadWasm = vi.fn(async () => wasmDetector);
    const info = await resolveDetector({ getNative: () => Native as never, loadWasm });
    expect(info).toEqual({ detector: wasmDetector, kind: "wasm" });
  });

  it("falls back to WASM when BarcodeDetector is absent (iOS)", async () => {
    const loadWasm = vi.fn(async () => wasmDetector);
    const info = await resolveDetector({ getNative: () => undefined, loadWasm });
    expect(info.kind).toBe("wasm");
    expect(loadWasm).toHaveBeenCalledWith(["ean_13", "ean_8", "upc_a", "upc_e"]);
  });

  it("throws ScannerError('unsupported') when the WASM cannot load", async () => {
    const err = await resolveDetector({ getNative: () => undefined, loadWasm: async () => { throw new Error("offline"); } }).catch((e) => e);
    expect(err).toBeInstanceOf(ScannerError);
    expect(err.code).toBe("unsupported");
  });
});

// ---- startScanner ---------------------------------------------------------
describe("startScanner", () => {
  function detectorReturning(values: string[]): DetectorInfo {
    return { kind: "native", detector: { detect: vi.fn(async () => values.map((rawValue) => ({ rawValue, format: "ean_13" }))) } };
  }

  it("requests the rear camera, plays inline/muted and emits debounced codes", async () => {
    vi.useFakeTimers();
    const video = fakeVideo();
    const onCode = vi.fn();
    const info = detectorReturning(["3017620422003"]);
    const h = startScanner(video, onCode, { resolveDetector: async () => info });
    await h.ready;
    expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ video: expect.objectContaining({ facingMode: "environment" }) }));
    expect(video.hasAttribute("playsinline")).toBe(true);
    expect(video.muted).toBe(true);

    await vi.advanceTimersByTimeAsync(1000); // ~12 frames
    expect((info.detector.detect as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThanOrEqual(10);
    expect(onCode).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2500);
    expect(onCode).toHaveBeenCalledTimes(2); // >3 s after first emit
    h.stop();
  });

  it("ignores codes with a bad check digit", async () => {
    vi.useFakeTimers();
    const onCode = vi.fn();
    const h = startScanner(fakeVideo(), onCode, { resolveDetector: async () => detectorReturning(["3017620422004"]) });
    await h.ready;
    await vi.advanceTimersByTimeAsync(500);
    expect(onCode).not.toHaveBeenCalled();
    h.stop();
  });

  it("stops the camera when hidden and restarts when visible", async () => {
    vi.useFakeTimers();
    const first = fakeStream();
    const second = fakeStream();
    getUserMedia.mockResolvedValueOnce(first.stream).mockResolvedValueOnce(second.stream);
    const info = detectorReturning([]);
    const onStart = vi.fn();
    const h = startScanner(fakeVideo(), vi.fn(), { resolveDetector: async () => info, onStart });
    await h.ready;
    expect(onStart).toHaveBeenCalledTimes(1);

    setVisibility("hidden");
    expect(first.track.stop).toHaveBeenCalled();
    const calls = (info.detector.detect as ReturnType<typeof vi.fn>).mock.calls.length;
    await vi.advanceTimersByTimeAsync(1000);
    expect((info.detector.detect as ReturnType<typeof vi.fn>).mock.calls.length).toBe(calls); // loop halted

    setVisibility("visible");
    await vi.advanceTimersByTimeAsync(10);
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(onStart).toHaveBeenCalledTimes(2);

    h.stop();
    expect(second.track.stop).toHaveBeenCalled();
    setVisibility("hidden");
    setVisibility("visible");
    await flush();
    expect(getUserMedia).toHaveBeenCalledTimes(2); // no restart after stop()
  });

  it("maps NotAllowedError to permission_denied", async () => {
    getUserMedia.mockRejectedValueOnce(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
    const onError = vi.fn();
    const h = startScanner(fakeVideo(), vi.fn(), { resolveDetector: async () => detectorReturning([]), onError });
    const err = await h.ready.catch((e) => e);
    expect(err).toBeInstanceOf(ScannerError);
    expect(err.code).toBe("permission_denied");
    expect(onError).toHaveBeenCalledWith(err);
  });

  it("maps NotFoundError to no_camera", async () => {
    getUserMedia.mockRejectedValueOnce(Object.assign(new Error("none"), { name: "NotFoundError" }));
    const err = await startScanner(fakeVideo(), vi.fn(), { resolveDetector: async () => detectorReturning([]) }).ready.catch((e) => e);
    expect(err.code).toBe("no_camera");
  });

  it("reports unsupported without getUserMedia", async () => {
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: undefined });
    const err = await startScanner(fakeVideo(), vi.fn()).ready.catch((e) => e);
    expect(err.code).toBe("unsupported");
  });

  it("releases the stream if stop() is called before the camera opens", async () => {
    const s = fakeStream();
    let resolve!: (m: MediaStream) => void;
    getUserMedia.mockReturnValueOnce(new Promise<MediaStream>((r) => (resolve = r)));
    const h = startScanner(fakeVideo(), vi.fn(), { resolveDetector: async () => detectorReturning([]) });
    h.stop();
    resolve(s.stream);
    await h.ready;
    expect(s.track.stop).toHaveBeenCalled();
  });
});
