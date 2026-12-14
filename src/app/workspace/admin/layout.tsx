import "server-only";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/dal";

/** Platform admin emails — hardcoded for now. */
const PLATFORM_ADMINS = new Set([
  "emanbukhori@gmail.com",
  "em4nbukhori@gmail.com",
  "aimanhazazun@innovative.edu.my",
]);

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (!PLATFORM_ADMINS.has(user.email ?? "")) notFound();
  return <>{children}</>;
}
