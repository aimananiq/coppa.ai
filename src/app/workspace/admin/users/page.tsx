import "server-only";

import type { Metadata } from "next";
import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "User Management — Admin" };

const fmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return fmt.format(new Date(iso));
  } catch {
    return "—";
  }
}

interface Membership {
  user_id: string;
  role: string;
  institution: { id: string; name: string } | null;
}

export default async function UsersPage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createServiceClient() as any;

  // All auth users (service role)
  const { data: authData } = await db.auth.admin.listUsers({ page: 1, perPage: 100 });
  const users = (authData?.users ?? []) as Array<{
    id: string;
    email?: string;
    user_metadata?: Record<string, unknown>;
    last_sign_in_at?: string | null;
    created_at: string;
  }>;

  // All memberships with institution names
  const { data: memberships } = (await db
    .from("memberships")
    .select("user_id, role, institution:institutions(id, name)")) as {
    data: Membership[] | null;
  };

  // Group memberships by user_id
  const membershipsByUser = new Map<string, Membership[]>();
  for (const m of memberships ?? []) {
    const existing = membershipsByUser.get(m.user_id) ?? [];
    existing.push(m);
    membershipsByUser.set(m.user_id, existing);
  }

  return (
    <div className="grid gap-8 max-w-6xl">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link
          href="/workspace/admin"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)] focus-visible:outline-2 focus-visible:outline-offset-2"
          aria-label="Back to Admin Dashboard"
        >
          <Icon name="arrow_back" size={20} aria-hidden />
        </Link>
        <div>
          <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
            User Management
          </h1>
          <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
            All registered users on the platform.{" "}
            <span className="tabular-nums">{users.length}</span> total.
          </p>
        </div>
      </div>

      {users.length === 0 ? (
        <Card variant="outlined" className="p-12 flex flex-col items-center gap-4 text-center">
          <Icon name="group" size={48} className="text-[var(--md-sys-color-outline)]" aria-hidden />
          <p className="text-[16px] text-[var(--md-sys-color-on-surface-variant)]">No users found.</p>
        </Card>
      ) : (
        <div
          className="overflow-x-auto rounded-[12px] border"
          style={{ borderColor: "var(--md-sys-color-outline-variant)" }}
        >
          <table
            className="w-full text-[13px] leading-[20px]"
            aria-label="Registered users"
          >
            <thead>
              <tr style={{ backgroundColor: "var(--md-sys-color-surface-container)" }}>
                {["Email", "Name", "Institutions", "Role", "Last Sign In", "Created"].map((h) => (
                  <th
                    key={h}
                    scope="col"
                    className="px-4 py-3 text-left font-medium whitespace-nowrap text-[var(--md-sys-color-on-surface-variant)]"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map((user, idx) => {
                const meta = user.user_metadata ?? {};
                const name =
                  (meta["display_name"] as string | undefined) ??
                  (meta["full_name"] as string | undefined) ??
                  "—";
                const userMemberships = membershipsByUser.get(user.id) ?? [];
                const institutionNames = userMemberships
                  .map((m) => m.institution?.name)
                  .filter(Boolean)
                  .join(", ");
                // Collect unique roles; show comma-separated
                const roles = [
                  ...new Set(userMemberships.map((m) => m.role).filter(Boolean)),
                ].join(", ");

                return (
                  <tr
                    key={user.id}
                    className="border-t"
                    style={
                      idx % 2 !== 0
                        ? { backgroundColor: "var(--md-sys-color-surface-container-low)" }
                        : undefined
                    }
                  >
                    {/* Email */}
                    <td className="px-4 py-3 font-medium text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                      {user.email ?? "—"}
                    </td>

                    {/* Name */}
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
                      {name}
                    </td>

                    {/* Institutions */}
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)]">
                      {institutionNames || (
                        <span className="text-[var(--md-sys-color-outline)]">None</span>
                      )}
                    </td>

                    {/* Role */}
                    <td className="px-4 py-3">
                      {roles ? (
                        <span
                          className="inline-flex h-6 items-center rounded-[6px] px-2 text-[11px] font-semibold uppercase tracking-[0.5px]"
                          style={{
                            backgroundColor:
                              "color-mix(in srgb, var(--md-sys-color-primary-container) 70%, transparent)",
                            color: "var(--md-sys-color-on-primary-container)",
                          }}
                        >
                          {roles}
                        </span>
                      ) : (
                        <span className="text-[var(--md-sys-color-outline)]">—</span>
                      )}
                    </td>

                    {/* Last Sign In */}
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                      {formatDate(user.last_sign_in_at)}
                    </td>

                    {/* Created */}
                    <td className="px-4 py-3 text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap">
                      {formatDate(user.created_at)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
