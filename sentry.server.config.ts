import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.SENTRY_DSN ?? "",

  // If DSN is empty, Sentry silently does nothing
  enabled: Boolean(process.env.SENTRY_DSN),

  tracesSampleRate: 0.1,

  environment: process.env.NODE_ENV,
});
