import type { Branch, Build } from "./api";

export const ROUTE_STORE = "/steamos-update-lock/versions";
export const ROUTE_DETAIL = "/steamos-update-lock/version";

/** Version picked in the store, read by the detail page (the B button goes back to the store). */
export const selection: { build: Build | null; branch: Branch; tab: Branch } = {
  build: null,
  branch: "stable",
  tab: "stable",
};
