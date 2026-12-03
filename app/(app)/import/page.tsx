import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ImportClient from "@/components/ImportClient";
import { allowedMethods } from "@/lib/method";
import { currentView } from "@/lib/method-server";

export default async function ImportPage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data: p } = await sb.from("profiles").select("*").eq("id", user.id).single();
  if (p?.role !== "admin") redirect("/entries");
  const view = await currentView(p);
  return <ImportClient methods={allowedMethods(p)} start={view === "all" ? "chime" : view} />;
}
