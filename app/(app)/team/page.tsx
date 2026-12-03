import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import TeamClient from "@/components/TeamClient";
import type { Profile } from "@/lib/types";

export default async function TeamPage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await sb.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "admin") redirect("/entries");
  // Services come from the same database function as the Services page, so both pages always list the same services.
  const [{ data }, { data: stats, error: svcErr }] = await Promise.all([
    sb.from("profiles").select("*").order("created_at"),
    sb.rpc("service_summary"),
  ]);
  const services = ((stats ?? []) as { service_id: number; name: string }[])
    .map((s) => ({ id: Number(s.service_id), name: s.name }))
    .sort((x, y) => x.name.localeCompare(y.name));
  return <TeamClient people={(data ?? []) as Profile[]} meId={user.id} services={services} servicesError={svcErr?.message ?? ""} />;
}
