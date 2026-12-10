import * as Sentry from "@sentry/nextjs";

// Set NEXT_PUBLIC_SENTRY_DSN in env to activate Sentry error monitoring.
// When unset, Sentry silently does nothing — no errors, no network requests.
Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN ?? "",

  // If DSN is empty, Sentry silently does nothing
  enabled: Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),

  // Adjust sampling in production
  tracesSampleRate: 0.1,
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 1.0,

  environment: process.env.NODE_ENV,
});
