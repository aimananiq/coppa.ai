import type { Metadata } from "next";
import { ActionForm } from "@/components/app/action-form";
import { MfaEnroll } from "@/components/settings/mfa-enroll";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";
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
    <div className="grid gap-6 max-w-2xl">
      {sp.required === "1" && (
        <Card variant="outlined" className="p-4 flex items-start gap-3" style={{ borderColor: "var(--md-sys-color-primary)", backgroundColor: "color-mix(in srgb, var(--md-sys-color-primary-container) 20%, transparent)" }}>
          <Icon name="info" size={20} className="shrink-0 mt-0.5 text-[var(--md-sys-color-on-primary-container)]" aria-hidden />
          <div>
            <p className="text-[16px] font-medium text-[var(--md-sys-color-on-primary-container)]">Two-factor authentication required</p>
            <p className="text-[14px] text-[var(--md-sys-color-on-primary-container)]">
              {membership?.institutionName ?? "Your institution"} requires owners and administrators to use two-factor authentication. Set it up below to continue.
            </p>
          </div>
        </Card>
      )}

      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">Security</h1>
      </div>

      <Card variant="outlined" className="p-6 grid gap-4">
        <div>
          <h2 className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">Two-factor authentication</h2>
          <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)] mt-1">
            Protect your account with a 6-digit code from an authenticator app at every sign-in.{" "}
            This session:{" "}
            <span
              className="inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-medium"
              style={assurance.current === "aal2"
                ? { backgroundColor: "var(--md-score-excellent-container)", color: "var(--md-score-excellent-on)" }
                : { backgroundColor: "var(--md-sys-color-surface-container-highest)", color: "var(--md-sys-color-on-surface-variant)" }
              }
            >
              {assurance.current === "aal2" ? "verified with 2FA" : "password only"}
            </span>
          </p>
        </div>
        {verified.length > 0 ? (
          <>
            <p role="status" className="text-[14px] font-medium text-[var(--md-sys-color-primary)]">
              Two-factor authentication is on for your account.
            </p>
            <ul className="divide-y divide-[var(--md-sys-color-outline-variant)] rounded-xl border border-[var(--md-sys-color-outline-variant)]">
              {verified.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-3">
                  <span className="text-[14px] text-[var(--md-sys-color-on-surface)]">
                    {f.friendly_name ?? "Authenticator"} · added {dateFmt.format(new Date(f.created_at))}
                  </span>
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
      </Card>

      {membership?.role === "owner" && (
        <Card variant="outlined" className="p-6 grid gap-4">
          <div>
            <h2 className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">Institution policy</h2>
            <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)] mt-1">
              When on, owners and administrators must use two-factor authentication. Until they do, the database grants them only
              member-level access. Changing this requires your own two-factor session.
            </p>
          </div>
          <ActionForm action={setMfaPolicy} submitLabel="Save policy" resetOnSuccess={false} ariaLabel="Two-factor policy">
            <label className="flex items-center gap-3 text-[14px] text-[var(--md-sys-color-on-surface)] cursor-pointer">
              <input
                type="checkbox"
                name="required"
                defaultChecked={membership.requireMfaAdmins}
                className="size-4 rounded"
              />
              Require two-factor authentication for owners and admins
            </label>
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
