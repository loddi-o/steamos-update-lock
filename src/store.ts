import type { Branch, Build } from "./api";

export const ROUTE_STORE = "/steamos-update-lock/versions";
export const ROUTE_DETAIL = "/steamos-update-lock/version";

/** Versione scelta nello store, letta dalla pagina di dettaglio (il tasto B torna allo store). */
export const selection: { build: Build | null; branch: Branch; tab: Branch } = {
  build: null,
  branch: "stable",
  tab: "stable",
};
