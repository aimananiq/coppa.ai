import "server-only";

import type { Metadata } from "next";
import { Check, CreditCard } from "lucide-react";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createTenantConfig, getTenantConfig } from "@/lib/tenant/config";
import { getMonthlyGenerationCount } from "@/lib/tenant/events";
import { TIER_LIMITS, type Tier } from "@/lib/tenant/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Subscription" };

interface TierDef {
  id: Tier;
  name: string;
  price: string;
  priceNote: string;
  features: string[];
}

const TIER_DEFS: TierDef[] = [
  {
    id: "free",
    name: "Free",
    price: "RM0",
    priceNote: "forever",
    features: [
      `${TIER_LIMITS.free.maxGenerations} generations / month`,
      "Web workspace only",
      `Up to ${TIER_LIMITS.free.maxRefs} references per document`,
      `Quality target: ${TIER_LIMITS.free.qualityTarget}%`,
    ],
  },
  {
    id: "basic",
    name: "Basic",
    price: "RM9.90",
    priceNote: "/ month",
    features: [
      `${TIER_LIMITS.basic.maxGenerations} generations / month`,
      "WhatsApp + Google Drive + web editor",
      `Up to ${TIER_LIMITS.basic.maxRefs} references per document`,
      `Quality target: ${TIER_LIMITS.basic.qualityTarget}%`,
      `Up to ${TIER_LIMITS.basic.maxRetries} quality retries`,
    ],
  },
  {
    id: "pro",
    name: "Pro",
    price: "RM29.90",
    priceNote: "/ month",
    features: [
      "Unlimited generations",
      "WhatsApp + Google Drive + web editor",
      `Up to ${TIER_LIMITS.pro.maxRefs} references per document`,
      `Quality target: ${TIER_LIMITS.pro.qualityTarget}%`,
      `Up to ${TIER_LIMITS.pro.maxRetries} quality retries`,
    ],
  },
];

export default async function SubscriptionPage() {
  const membership = await requireMembership();
  const supabase = await createClient();

  let config = await getTenantConfig(supabase, membership.institutionId);
  if (!config) {
    config = await createTenantConfig(supabase, membership.institutionId);
  }

  const monthlyCount = await getMonthlyGenerationCount(supabase, membership.institutionId);
  const currentTier = config.tier;
  const limits = TIER_LIMITS[currentTier];
  const maxLabel =
    limits.maxGenerations === -1 ? "Unlimited" : String(limits.maxGenerations);

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="size-4" aria-hidden />
            Subscription
          </CardTitle>
          <CardDescription>Your current plan and usage this month.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium capitalize">{currentTier} plan</span>
            <Badge variant="outline">
              {monthlyCount} / {maxLabel} generations this month
            </Badge>
          </div>

          {limits.maxGenerations !== -1 && (
            <div
              role="meter"
              aria-label="Monthly generation usage"
              aria-valuenow={monthlyCount}
              aria-valuemin={0}
              aria-valuemax={limits.maxGenerations}
              className="h-2 w-full overflow-hidden rounded-full bg-muted"
            >
              <div
                aria-hidden
                className="h-full rounded-full bg-primary transition-all"
                style={{
                  width: `${Math.min(100, (monthlyCount / limits.maxGenerations) * 100)}%`,
                }}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <section aria-labelledby="plans-heading">
        <h2 id="plans-heading" className="mb-3 font-semibold">
          Plans
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {TIER_DEFS.map((tier) => {
            const isCurrent = tier.id === currentTier;
            return (
              <div
                key={tier.id}
                aria-label={`${tier.name} plan${isCurrent ? " (current)" : ""}`}
                className={[
                  "rounded-2xl border p-5 grid gap-3",
                  isCurrent ? "border-primary bg-primary/5" : "bg-card",
                ].join(" ")}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{tier.name}</span>
                  {isCurrent && (
                    <Badge className="text-xs">Current</Badge>
                  )}
                </div>
                <p className="text-2xl font-bold">
                  {tier.price}
                  <span className="ml-1 text-sm font-normal text-muted-foreground">
                    {tier.priceNote}
                  </span>
                </p>
                <ul className="grid gap-1.5" aria-label={`${tier.name} plan features`}>
                  {tier.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2 text-sm">
                      <Check
                        className="mt-0.5 size-3.5 shrink-0 text-green-600"
                        aria-hidden
                      />
                      {feature}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
