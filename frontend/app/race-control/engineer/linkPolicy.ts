// Chat answers are model output shaped by outside text, so a link is clickable only
// for hosts the product already trusts; anything else is shown as plain text.
export const TRUSTED_HOSTS = ["formula1.com", "fia.com", "wikipedia.org", "openf1.org", "pirelli.com"];

export function parseHttps(href: string | undefined): URL | null {
  try {
    const url = new URL(href ?? "");
    return url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

export function safeHref(href: string | undefined): string | null {
  const url = parseHttps(href);
  if (url === null) return null;
  const trusted =
    url.host === window.location.host ||
    TRUSTED_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
  return trusted ? url.href : null;
}
