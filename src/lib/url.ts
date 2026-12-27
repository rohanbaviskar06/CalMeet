/**
 * Canonical Application URL resolver.
 * Never falls back to stale vercel preview domains or localhost in production links.
 */
export function getAppUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    (process.env.NODE_ENV === "production" ? "https://calmeet.app" : "http://localhost:3000");

  return configured.replace(/\/+$/, "");
}

export const CANONICAL_DOMAIN = "calmeet.app";
