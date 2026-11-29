import { definePlugin, routerHook, toaster } from "@decky/api";
import { ErrorBoundary, staticClasses } from "@decky/ui";
import { FaLock, FaLockOpen } from "react-icons/fa";
import { api } from "./api";
import { QuickPanel } from "./pages/QuickPanel";
import { VersionDetail } from "./pages/VersionDetail";
import { VersionStore } from "./pages/VersionStore";
import { ROUTE_DETAIL, ROUTE_STORE } from "./store";

const FOCUS_CSS = `
.sul-bbcode .sul-focus { background: #ffffff14; border-radius: 4px; }
`;

/** Notifica a ogni avvio: 🔒 se il lucchetto funziona, 🔓 se gli aggiornamenti sono attivi. */
async function bootToast() {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const s = await api.getStatus();
      if (s.error && !s.installed) throw new Error(s.error);
      const ver = s.os_version ? `SteamOS ${s.os_version}` : "SteamOS";
      if (!s.installed) {
        toaster.toast({
          title: "⚠️🔓 Lucchetto aggiornamenti non installato",
          body: "Apri SteamOS Update Lock per installarlo.",
          icon: <FaLockOpen />,
          duration: 8000,
        });
      } else if (!s.healthy) {
        toaster.toast({
          title: "⚠️🔓 Lucchetto aggiornamenti non funzionante",
          body: "Lo stato non è coerente: apri il plugin e premi Ripara.",
          icon: <FaLockOpen />,
          duration: 8000,
        });
      } else if (s.locked) {
        toaster.toast({
          title: "🔒 Aggiornamenti SteamOS bloccati",
          body: `${ver} è protetto: nessun aggiornamento verrà installato.`,
          icon: <FaLock />,
          duration: 6000,
        });
      } else {
        toaster.toast({
          title: "🔓 Aggiornamenti SteamOS attivi",
          body: `Il lucchetto è disattivato: ${ver} può aggiornarsi.`,
          icon: <FaLockOpen />,
          duration: 6000,
        });
      }
      return;
    } catch (e) {
      await new Promise((r) => setTimeout(r, 2000));
      if (attempt === 4) void api.log("error", `bootToast: ${e}`);
    }
  }
}

export default definePlugin(() => {
  const style = document.createElement("style");
  style.textContent = FOCUS_CSS;
  document.head.appendChild(style);

  routerHook.addRoute(ROUTE_STORE, () => (
    <ErrorBoundary>
      <VersionStore />
    </ErrorBoundary>
  ), { exact: true });
  routerHook.addRoute(ROUTE_DETAIL, () => (
    <ErrorBoundary>
      <VersionDetail />
    </ErrorBoundary>
  ), { exact: true });

  void bootToast();

  return {
    name: "SteamOS Update Lock",
    titleView: <div className={staticClasses.Title}>🔒 SteamOS Update Lock</div>,
    content: (
      <ErrorBoundary>
        <QuickPanel />
      </ErrorBoundary>
    ),
    icon: <FaLock />,
    onDismount() {
      routerHook.removeRoute(ROUTE_STORE);
      routerHook.removeRoute(ROUTE_DETAIL);
      style.remove();
    },
  };
});
