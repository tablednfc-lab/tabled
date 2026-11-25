import "server-only";
import { redirect } from "next/navigation";
import { getSession } from "./session";

export function isPlatformAdmin(user: { role?: string | null } | null | undefined) {
  return user?.role === "admin";
}

export async function requireAdmin() {
  const session = await getSession();
  if (!session) redirect("/admin/login");
  if (!isPlatformAdmin(session.user)) redirect("/dashboard");
  return session.user;
}
