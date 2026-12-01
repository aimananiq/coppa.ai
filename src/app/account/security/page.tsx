import type { Metadata } from "next";
import { ActionForm } from "@/components/app/action-form";
import { MfaEnroll } from "@/components/settings/mfa-enroll";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { removeFactor, setMfaPolicy } from "@/lib/actions/mfa";
import { getActiveMembership, getAssurance } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Security" };
const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

export default async function SecurityPage({ searchParams }: PageProps<"/account/security">) {
  // No membership redirect here: this page must work before/without workspace access.
  const membership = await getActiveMembership();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: factors }, assurance] = await Promise.all([supabase.auth.mfa.listFactors(), getAssurance()]);
  const verified = (factors?.totp ?? []).filter((f) => f.status === "verified");

  return (
    <div className="grid gap-6">
      {sp.required === "1" && (
        <Alert>
          <AlertTitle>Two-factor authentication required</AlertTitle>
          <AlertDescription>
            {membership?.institutionName ?? "Your institution"} requires owners and administrators to use two-factor authentication. Set it up below to continue.
          </AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Two-factor authentication</CardTitle>
          <CardDescription>
            Protect your account with a 6-digit code from an authenticator app at every sign-in.{" "}
            This session: <Badge variant={assurance.current === "aal2" ? "default" : "outline"}>{assurance.current === "aal2" ? "verified with 2FA" : "password only"}</Badge>
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {verified.length > 0 ? (
            <>
            <p role="status" className="text-sm font-medium text-primary">Two-factor authentication is on for your account.</p>
            <ul className="divide-y rounded-xl border">
              {verified.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span>{f.friendly_name ?? "Authenticator"} · added {dateFmt.format(new Date(f.created_at))}</span>
                  <ActionForm action={removeFactor} submitLabel="Remove" size="sm" variant="ghost" confirmMessage="I understand my account will be less protected.">
                    <input type="hidden" name="factorId" value={f.id} />
                  </ActionForm>
                </li>
              ))}
            </ul>
            </>
          ) : (
            <MfaEnroll />
          )}
        </CardContent>
      </Card>

      {membership?.role === "owner" && (
        <Card>
          <CardHeader>
            <CardTitle>Institution policy</CardTitle>
            <CardDescription>
              When on, owners and administrators must use two-factor authentication. Until they do, the database grants them only
              member-level access. Changing this requires your own two-factor session.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ActionForm action={setMfaPolicy} submitLabel="Save policy" resetOnSuccess={false} ariaLabel="Two-factor policy">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="required" defaultChecked={membership.requireMfaAdmins} /> Require two-factor authentication for owners and admins
              </label>
            </ActionForm>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
