import { createRoot } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";
import App from "./App.tsx";
import "@fontsource-variable/geist/wght.css"; // fonte da CoinPag Sub (tema seller/site)
import "./index.css";
import "./styles/coinpag-seller.css";
import "./styles/coinpag-admin.css";
import { initAntiTamper } from "./lib/antiTamper";
import { registerServerPixCharge } from "./features/pix-charge/serverPixCharge";

initAntiTamper();
// "Cobrar via Pix" passa a falar com a função `sub-pix` (no vitrine o processador de exemplo já foi posto e fica).
registerServerPixCharge();

const clearDevelopmentServiceWorkers = async () => {
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.map((registration) => registration.unregister()));

  if ("caches" in window) {
    const cacheKeys = await caches.keys();
    await Promise.all(cacheKeys.map((key) => caches.delete(key)));
  }
};

// Register service worker only for production builds.
// In Vite preview/dev, cache-first SW responses can mix stale .vite chunks
// with fresh React chunks and trigger invalid hook calls.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    if (import.meta.env.PROD) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    } else {
      clearDevelopmentServiceWorkers().catch(() => {});
    }
  });
}

createRoot(document.getElementById("root")!).render(
  <HelmetProvider>
    <App />
  </HelmetProvider>
);
