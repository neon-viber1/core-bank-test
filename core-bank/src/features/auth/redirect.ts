export const LOGIN_ROUTE = "/sign-in";
const FALLBACK = "/";

function isUnsafe(value: string): boolean {
  // Control characters, backslashes and schemes are never part of an in-app path.
  const hasControl = Array.from(value).some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f);
  return hasControl || value.includes("\\") || /^[a-z][a-z0-9+.-]*:/i.test(value);
}

function isLoginRoute(pathname: string): boolean {
  return pathname === LOGIN_ROUTE || pathname === `${LOGIN_ROUTE}/`;
}

/** Accepts only in-app absolute paths; anything else falls back to "/". */
export function sanitizeReturnTo(value: string | null | undefined): string {
  if (typeof value !== "string" || value.length === 0) return FALLBACK;
  const candidates = [value];
  try {
    candidates.push(decodeURIComponent(value));
  } catch {
    return FALLBACK;
  }
  for (const candidate of candidates) {
    if (!candidate.startsWith("/") || candidate.startsWith("//")) return FALLBACK;
    if (isUnsafe(candidate)) return FALLBACK;
    // Match the browser's path after it resolves dot segments.
    const { pathname } = new URL(candidate, "https://portal.test");
    if (pathname.startsWith("//") || isLoginRoute(pathname)) return FALLBACK;
  }
  return value;
}

export function buildLoginUrl(returnTo?: string | null): string {
  const target = sanitizeReturnTo(returnTo);
  if (target === FALLBACK) return LOGIN_ROUTE;
  return `${LOGIN_ROUTE}?returnTo=${encodeURIComponent(target)}`;
}

export function readReturnTo(loginUrl: string): string {
  const query = loginUrl.split("#", 1)[0]!.split("?")[1] ?? "";
  return sanitizeReturnTo(new URLSearchParams(query).get("returnTo"));
}
