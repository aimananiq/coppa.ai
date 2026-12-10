import * as Sentry from "@sentry/nextjs";

// Set SENTRY_DSN in env to activate Sentry error monitoring.
// When unset, Sentry silently does nothing — no errors, no network requests.
Sentry.init({
  dsn: process.env.SENTRY_DSN ?? "",

  // If DSN is empty, Sentry silently does nothing
  enabled: Boolean(process.env.SENTRY_DSN),

  tracesSampleRate: 0.1,

  environment: process.env.NODE_ENV,
});
