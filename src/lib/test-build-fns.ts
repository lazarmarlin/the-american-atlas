/**
 * The deployed server only keeps the server functions that the app's own
 * screens use. Features still being tried in the Atlas Test build have no
 * screen on main yet, so their server functions are referenced here; without
 * this, the server leaves them out and every call from the test app fails
 * ("Failed to fetch"). Nothing here runs: it's only a reference.
 */
export const testBuildServerFns = [() => import("@/lib/hunt")];
