/**
 * Content-Security-Policy with a per-request nonce (SECURITY H-2).
 * Next.js reads the nonce from the request CSP header and applies it to its own scripts.
 */
export function buildCsp(nonce: string, opts: { dev: boolean; supabaseUrl?: string; appUrl?: string }): string {
  const connect = ["'self'"];
  if (opts.supabaseUrl) connect.push(new URL(opts.supabaseUrl).origin);
  if (opts.dev) connect.push("ws:", "wss:"); // HMR websocket
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${opts.dev ? " 'unsafe-eval'" : ""}`,
    // Inline <style> elements need the nonce (dev tooling injects un-nonced styles, so dev allows inline).
    `style-src 'self' https://fonts.googleapis.com ${opts.dev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    // style="" attributes (React inline styles, editor, UI primitives) cannot carry nonces.
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' https://fonts.gstatic.com",
    `connect-src ${connect.join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (opts.appUrl?.startsWith("https://")) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

export function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}
