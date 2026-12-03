import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import WithdrawsClient from "@/components/WithdrawsClient";
import type { Profile } from "@/lib/types";

export default async function WithdrawsPage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await sb.from("profiles").select("*").eq("id", user.id).single();
  if (!profile) redirect("/login");
  return <WithdrawsClient profile={profile as Profile} />;
}
