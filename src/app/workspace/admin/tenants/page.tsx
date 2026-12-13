import "server-only";

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";
import { TenantTable, type TenantRowData } from "./tenant-search";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tenant Management — Admin" };

export default async function TenantsPage() {
  // Service role client — bypasses RLS for platform-wide admin queries.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createServiceClient() as any;

  const [
    { data: institutions },
    { data: configs },
    { data: balances },
    { data: members },
    { data: genEvents },
    { data: contacts },
  ] = await Promise.all([
    db
      .from("institutions")
      .select("id, name, slug, created_at")
      .order("created_at", { ascending: false }) as Promise<{
      data: Array<{
        id: string;
        name: string;
        slug: string;
        created_at: string;
      }> | null;
    }>,

    db
      .from("tenant_config")
      .select(
        "institution_id, tier, onboarding_complete, google_drive_connected, platform_token_budget, platform_tokens_used",
      ) as Promise<{
      data: Array<{
        institution_id: string;
        tier: string;
        onboarding_complete: boolean;
        google_drive_connected: boolean;
        platform_token_budget: number | null;
        platform_tokens_used: number | null;
      }> | null;
    }>,

    db
      .from("credit_balances")
      .select("institution_id, monthly_credits, purchased_credits") as Promise<{
      data: Array<{
        institution_id: string;
        monthly_credits: number;
        purchased_credits: number;
      }> | null;
    }>,

    db.from("memberships").select("institution_id") as Promise<{
      data: Array<{ institution_id: string }> | null;
    }>,

    db
      .from("generation_events")
      .select("institution_id, status") as Promise<{
      data: Array<{ institution_id: string; status: string }> | null;
    }>,

    db.from("whatsapp_contacts").select("institution_id") as Promise<{
      data: Array<{ institution_id: string }> | null;
    }>,
  ]);

  // Build lookup maps
  const configMap = new Map(
    (configs ?? []).map((c) => [c.institution_id, c]),
  );

  const balanceMap = new Map(
    (balances ?? []).map((b) => [b.institution_id, b]),
  );

  // Count members per institution
  const memberCount = new Map<string, number>();
  for (const m of members ?? []) {
    memberCount.set(m.institution_id, (memberCount.get(m.institution_id) ?? 0) + 1);
  }

  // Count generation events per institution with status breakdown
  type GenCounts = { total: number; completed: number; failed: number };
  const genCount = new Map<string, GenCounts>();
  for (const g of genEvents ?? []) {
    const existing = genCount.get(g.institution_id) ?? { total: 0, completed: 0, failed: 0 };
    existing.total += 1;
    if (g.status === "completed") existing.completed += 1;
    if (g.status === "failed") existing.failed += 1;
    genCount.set(g.institution_id, existing);
  }

  // Count WhatsApp contacts per institution
  const contactCount = new Map<string, number>();
  for (const c of contacts ?? []) {
    contactCount.set(c.institution_id, (contactCount.get(c.institution_id) ?? 0) + 1);
  }

  // Build serialisable row data
  const tenants: TenantRowData[] = (institutions ?? []).map((inst) => {
    const cfg = configMap.get(inst.id);
    const bal = balanceMap.get(inst.id);
    const monthly = bal?.monthly_credits ?? 0;
    const purchased = bal?.purchased_credits ?? 0;
    const gen = genCount.get(inst.id) ?? { total: 0, completed: 0, failed: 0 };

    return {
      id: inst.id,
      name: inst.name,
      slug: inst.slug,
      tier: cfg?.tier ?? "free",
      credits: monthly + purchased,
      monthlyCredits: monthly,
      purchasedCredits: purchased,
      members: memberCount.get(inst.id) ?? 0,
      generations: gen.total,
      completed: gen.completed,
      failed: gen.failed,
      contacts: contactCount.get(inst.id) ?? 0,
      driveConnected: cfg?.google_drive_connected ?? false,
      onboardingComplete: cfg?.onboarding_complete ?? false,
      createdAt: inst.created_at,
    };
  });

  const totalInstitutions = tenants.length;
  const activeCount = tenants.filter((t) => t.onboardingComplete).length;
  const totalCredits = tenants.reduce((sum, t) => sum + t.credits, 0);
  const totalContacts = tenants.reduce((sum, t) => sum + t.contacts, 0);

  return (
    <div className="grid gap-8 max-w-6xl">
      {/* Page header */}
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
          Tenant Management
        </h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          Manage all institutions on the platform.
        </p>
      </div>

      {/* Summary stats */}
      <div className="grid gap-4 grid-cols-2 sm:grid-cols-4">
        <Card variant="filled" className="p-5 grid gap-1">
          <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
            Total Institutions
          </p>
          <p className="text-[32px] leading-[40px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
            {totalInstitutions}
          </p>
        </Card>

        <Card
          variant="filled"
          className="p-5 grid gap-1"
          style={{
            backgroundColor:
              "color-mix(in srgb, var(--md-score-excellent-container) 60%, transparent)",
          }}
        >
          <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
            Active
          </p>
          <p
            className="text-[32px] leading-[40px] tabular-nums font-normal"
            style={{ color: "var(--md-score-excellent)" }}
          >
            {activeCount}
          </p>
        </Card>

        <Card variant="filled" className="p-5 grid gap-1">
          <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
            Total Credits
          </p>
          <p className="text-[32px] leading-[40px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
            {totalCredits}
          </p>
        </Card>

        <Card variant="filled" className="p-5 flex items-center gap-3">
          <div
            className="size-10 rounded-full flex items-center justify-center shrink-0"
            style={{
              backgroundColor: "var(--md-sys-color-primary-container)",
              color: "var(--md-sys-color-on-primary-container)",
            }}
          >
            <Icon name="chat" size={20} aria-hidden />
          </div>
          <div>
            <p className="text-[12px] font-medium uppercase tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)]">
              WA Contacts
            </p>
            <p className="text-[22px] leading-[28px] tabular-nums font-normal text-[var(--md-sys-color-on-surface)]">
              {totalContacts}
            </p>
          </div>
        </Card>
      </div>

      {/* Tenant table with client-side search */}
      <section aria-labelledby="tenants-heading">
        <h2
          id="tenants-heading"
          className="mb-4 text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]"
        >
          All Institutions
        </h2>
        {tenants.length > 0 ? (
          <TenantTable tenants={tenants} />
        ) : (
          <Card
            variant="outlined"
            className="p-12 flex flex-col items-center gap-3 text-center"
          >
            <Icon
              name="domain"
              size={48}
              className="text-[var(--md-sys-color-outline)]"
            />
            <p
              className="text-[16px]"
              style={{ color: "var(--md-sys-color-on-surface-variant)" }}
            >
              No institutions found.
            </p>
          </Card>
        )}
      </section>
    </div>
  );
}
