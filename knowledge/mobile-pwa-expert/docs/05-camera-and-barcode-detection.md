# Camera access (getUserMedia) and the Barcode Detection API
Source: https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia
Source: https://developer.mozilla.org/en-US/docs/Web/API/Barcode_Detection_API
Retrieved: 2026-12-10 (via FireCrawl scrape)

## `navigator.mediaDevices.getUserMedia(constraints)`
- **Secure context only.** In an insecure context `navigator.mediaDevices` is `undefined`, so calling it throws a `TypeError`.
- Always asks for user permission. The browser may remember the choice per domain, but must ask at least the first time and must show an "in use" indicator.
- Only the **top-level document** can ask, unless an `<iframe>` is granted it via Permissions Policy (`allow="camera"`; header `Permissions-Policy: camera=(self)`). A sandboxed iframe needs `allow-same-origin`.
- The promise may **never settle** if the user ignores the prompt. Do not block the UI on it; keep manual entry available.
- `video` and `audio` default to `false`. Constraints with neither one always reject.

### Errors (DOMException `name`)
| Name | Meaning |
|---|---|
| `NotAllowedError` | User or browser denied access, insecure context, or Permissions Policy blocks it (older spec used `SecurityError`) |
| `NotFoundError` | No device matching the requested kind or constraints |
| `NotReadableError` | Permission granted but the OS, browser or page can't use the device (e.g. in use elsewhere, hardware error) |
| `OverconstrainedError` | A required constraint (`min`/`max`/`exact`) can't be met. `.constraint` names it. Can happen **before** any prompt |
| `AbortError` | Other problem that stopped the device being used |
| `InvalidStateError` | The document is not fully active |
| `SecurityError` | User media support is disabled on the Document |
| `TypeError` | Empty or all-false constraints, or insecure context |

### Constraints
- Plain values and `ideal` are **preferences**. `min`, `max` and `exact` are **required** and reject with `OverconstrainedError` if they can't be met.
- Rear camera preferred: `video: { facingMode: "environment" }`. Rear camera **required**: `facingMode: { exact: "environment" }`. (`"user"` = front.)
- `deviceId` from `enumerateDevices()` picks a specific camera (use `exact` to require it). The user's choice in the permission prompt may override it.
- Resolution and frame-rate example: `{ width: { ideal: 1280 }, height: { ideal: 720 } }`, `frameRate: { ideal: 10, max: 15 }`.

## Barcode Detection API (`BarcodeDetector`)
- Status: **Experimental, not Baseline, Limited availability.** Secure context; also available in Web Workers.
- `new BarcodeDetector({ formats: [...] })`. `BarcodeDetector.getSupportedFormats()` returns a Promise of the formats this UA supports.
- `detector.detect(image)` returns a Promise of an array of results (`rawValue`, etc.). `image` can be `HTMLImageElement`, `SVGImageElement`, **`HTMLVideoElement`**, `HTMLCanvasElement`, `ImageBitmap`, `OffscreenCanvas`, `VideoFrame`, `Blob` or `ImageData`.
- Formats: `aztec`, `code_128`, `code_39`, `code_93`, `codabar`, `data_matrix`, **`ean_13`**, **`ean_8`**, `itf`, `pdf417`, `qr_code`, **`upc_a`**, **`upc_e`**, `unknown`. UPC-A is a subset of EAN-13 (a leading 0).
- Feature test: `"BarcodeDetector" in globalThis`.

### Compatibility (MDN compat table as retrieved)
| Browser | `BarcodeDetector` |
|---|---|
| Chrome Android 83+, Samsung Internet 13+, WebView Android 83+, Opera Android 59+ | Full support |
| Chrome desktop 88+, Edge 83+, Opera 69+ | **Partial** |
| Safari desktop 17 / Safari on iOS 17 | **No support** (disabled behind a flag) |
| WebView on iOS, Firefox, Firefox for Android | No support |

## How Manna uses this
- iOS has no `BarcodeDetector` (every iOS browser is WebKit), so Manna lazy-loads the `barcode-detector` ponyfill (zxing-wasm) when the native detector is missing **or** `getSupportedFormats()` lacks `ean_13`. The `.wasm` is self-hosted and cached `CacheFirst` (see 04).
- Request `facingMode: "environment"` as a preference, not `exact`: laptops and some tablets have no rear camera, and `exact` would fail with `OverconstrainedError`.
- Map errors to UI: `NotAllowedError` -> "camera blocked, here's how to allow it, or type the barcode"; `NotFoundError` / `OverconstrainedError` -> manual entry; `NotReadableError` -> "camera busy in another app".
- The video element needs `playsinline` (and `muted`) on iOS. Stop all tracks (`stream.getTracks().forEach(t => t.stop())`) when the page is hidden, which also turns off the camera indicator (agent rule; see docs/03).
- Manual barcode entry must always be available. The scanner is an enhancement, never the only path.
