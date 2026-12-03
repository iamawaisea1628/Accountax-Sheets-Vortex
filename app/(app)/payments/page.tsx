import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import PaymentsClient from "@/components/PaymentsClient";
import type { Profile } from "@/lib/types";
import { currentView } from "@/lib/method-server";

export default async function PaymentsPage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await sb.from("profiles").select("*").eq("id", user.id).single();
  if (!profile) redirect("/login");
  const me = profile as Profile;
  const view = await currentView(me);
  // Approving a request needs the account list and shift list of the request's method.
  const [{ data: accts }, { data: shifts }] = await Promise.all([
    sb.from("accounts").select("name, method").eq("active", true).order("name"),
    sb.from("shifts").select("name, method, active").order("id"),
  ]);
  return (
    <PaymentsClient
      key={view}
      profile={me}
      view={view}
      accounts={(accts ?? []).map((a) => ({ name: a.name as string, method: a.method as string }))}
      shifts={(shifts ?? []).filter((s) => s.active !== false).map((s) => ({ name: s.name as string, method: s.method as string }))}
    />
  );
}
