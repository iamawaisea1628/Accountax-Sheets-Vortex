import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import BalancesClient from "@/components/BalancesClient";
import { currentView } from "@/lib/method-server";

export default async function BalancesPage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await sb.from("profiles").select("*").eq("id", user.id).single();
  if (!me || me.role === "service") redirect("/login");
  const view = await currentView(me);
  // Offices and shifts of the picked method; the All view merges Chime and Stripe names.
  const list = (table: string, by = "name") => {
    const q = sb.from(table).select("name").eq("active", true).order(by);
    return view === "all" ? q : q.eq("method", view);
  };
  const [{ data: offices }, { data: sOffices }, { data: shifts }] = await Promise.all([list("offices"), list("service_offices"), list("shifts", "id")]);
  const names = (d: { name: string }[] | null, sort = true) => {
    const u = Array.from(new Set((d ?? []).map((x) => x.name)));
    return sort ? u.sort((a, b) => a.localeCompare(b)) : u;
  };
  return <BalancesClient key={view} view={view} offices={names(offices)} serviceOffices={names(sOffices)} shifts={names(shifts, false)} />;
}
