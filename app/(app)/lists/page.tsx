import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ListsClient from "@/components/ListsClient";
import { allowedMethods } from "@/lib/method";
import { currentView } from "@/lib/method-server";

export default async function ListsPage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data: p } = await sb.from("profiles").select("*").eq("id", user.id).single();
  if (!p || p.role === "service") redirect("/entries");
  const methods = allowedMethods(p);
  const view = await currentView(p);
  return <ListsClient isAdmin={p.role === "admin"} methods={methods} start={view === "all" ? methods[0] : view} />;
}
