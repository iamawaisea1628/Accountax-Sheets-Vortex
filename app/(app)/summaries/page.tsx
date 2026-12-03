import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SummariesClient from "@/components/SummariesClient";
import { currentView } from "@/lib/method-server";

export default async function SummariesPage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await sb.from("profiles").select("*").eq("id", user.id).single();
  if (!me) redirect("/login");
  const view = await currentView(me);
  const list = (table: string, by = "name") => {
    const q = sb.from(table).select("name").order(by);
    return view === "all" ? q : q.eq("method", view);
  };
  const [{ data: offices }, { data: sOffices }, { data: shifts }] = await Promise.all([list("offices"), list("service_offices"), list("shifts", "id")]);
  return <SummariesClient key={view} view={view} offices={Array.from(new Set([...(offices ?? []), ...(sOffices ?? [])].map((o) => o.name as string))).sort((a, b) => a.localeCompare(b))} shifts={Array.from(new Set((shifts ?? []).map((s) => s.name as string)))} />;
}
