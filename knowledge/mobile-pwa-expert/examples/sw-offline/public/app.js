// Page script: register the SW, then show one API value and where it came from.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js", { scope: "/" });
}
const out = document.getElementById("api");
const src = document.getElementById("source");
try {
  const res = await fetch("/api/time");
  const body = await res.json();
  out.textContent = res.ok ? String(body.time) : `error ${res.status}`;
  src.textContent = res.headers.get("x-sw-source") ?? "network";
} catch {
  out.textContent = "offline, no data";
}
document.documentElement.dataset.ready = "1";
