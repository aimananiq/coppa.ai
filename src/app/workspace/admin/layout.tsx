import "server-only";
import { requireMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const membership = await requireMembership();
  if (!can(membership.role, "institution.manage")) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <div className="text-center max-w-md">
          <p className="text-[22px] font-semibold mb-2">Admin Access Required</p>
          <p className="text-sm text-[var(--md-sys-color-on-surface-variant)] mb-2">
            Your role: <strong>{membership.role}</strong> on <strong>{membership.institutionName}</strong>
          </p>
          <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
            Only owners and admins can access this page. Switch to an institution where you are an owner.
          </p>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
