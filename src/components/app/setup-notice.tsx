import { AlertTriangle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export function SetupNotice() {
  return (
    <Alert>
      <AlertTriangle aria-hidden />
      <AlertTitle>Supabase is not configured</AlertTitle>
      <AlertDescription>
        Copy <code>.env.example</code> to <code>.env.local</code>, run <code>pnpm db:start</code>, and fill in the
        Supabase URL and publishable key. See docs/DEPLOYMENT.md.
      </AlertDescription>
    </Alert>
  );
}
