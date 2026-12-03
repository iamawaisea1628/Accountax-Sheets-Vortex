import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import EntrySheet from "@/components/EntrySheet";
import type { Profile } from "@/lib/types";
import { currentView } from "@/lib/method-server";

export default async function EntriesPage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await sb.from("profiles").select("*").eq("id", user.id).single();
  if (!profile) redirect("/login");
  const me = profile as Profile;
  // Lists belong to a method (Chime or Stripe). The All view uses both, only for filters.
  const view = await currentView(me);
  const list = (table: string, cols: string, by = "name") => {
    const q = sb.from(table).select(cols).order(by);
    return view === "all" ? q : q.eq("method", view);
  };
  const { data: people } = await sb.from("profiles").select("id, full_name").order("full_name");
  const [{ data: offices }, { data: shifts }, { data: accts }, { data: groups }, { data: sOffices }, { data: types }] = await Promise.all([
    list("offices", "name, active"),
    list("shifts", "name, active", "id"),
    list("accounts", "name").eq("active", true),
    list("groups", "name").eq("active", true),
    list("service_offices", "name, active"),
    list("account_types", "name").eq("active", true),
  ]) as unknown as { data: { name: string; active?: boolean }[] | null }[];
  const uniq = (xs: string[]) => Array.from(new Set(xs));
  const managers = me.role === "admin"
    ? (people ?? []).map((p) => ({ id: p.id as string, name: (p.full_name as string) || "Unnamed" }))
    : [{ id: me.id, name: me.full_name }];
  return (
    <EntrySheet
      key={view}
      view={view}
      accountTypes={(types ?? []).map((t) => t.name)}
      profile={me}
      offices={(offices ?? []).filter((o) => o.active).map((o) => o.name as string)}
      shifts={(shifts ?? []).filter((x) => x.active).map((x) => x.name as string)}
      allOffices={uniq((offices ?? []).map((o) => o.name as string)).sort((a, b) => a.localeCompare(b))}
      serviceOffices={(sOffices ?? []).filter((o) => o.active).map((o) => o.name as string)}
      allServiceOffices={uniq((sOffices ?? []).map((o) => o.name as string)).sort((a, b) => a.localeCompare(b))}
      allShifts={uniq((shifts ?? []).map((x) => x.name as string))}
      accounts={(accts ?? []).map((a) => a.name as string)}
      groups={(groups ?? []).map((g) => g.name as string)}
      managers={managers}
    />
  );
}
