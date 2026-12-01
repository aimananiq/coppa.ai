import { describe, expect, it } from "vitest";
import { ROLES, can, canAssignRole, isRole, permissionsFor } from "@/lib/rbac/roles";

describe("rbac", () => {
  it("owner has every permission", () => {
    expect(can("owner", "institution.manage")).toBe(true);
    expect(can("owner", "documents.delete")).toBe(true);
  });

  it("viewer has no write permissions", () => {
    expect(permissionsFor("viewer")).toHaveLength(0);
    expect(can("viewer", "agents.use")).toBe(false);
  });

  it("lecturer can create documents and use agents but not approve", () => {
    expect(can("lecturer", "documents.create")).toBe(true);
    expect(can("lecturer", "agents.use")).toBe(true);
    expect(can("lecturer", "documents.approve")).toBe(false);
    expect(can("lecturer", "documents.delete")).toBe(false);
  });

  it("only owners can assign the owner role", () => {
    expect(canAssignRole("owner", "owner")).toBe(true);
    expect(canAssignRole("admin", "owner")).toBe(false);
    expect(canAssignRole("admin", "lecturer")).toBe(true);
    expect(canAssignRole("lecturer", "viewer")).toBe(false);
  });

  it("isRole guards unknown values", () => {
    for (const r of ROLES) expect(isRole(r)).toBe(true);
    expect(isRole("superuser")).toBe(false);
    expect(isRole(undefined)).toBe(false);
  });
});
