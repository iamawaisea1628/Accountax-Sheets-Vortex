"use client";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Mark, ProfileMenu } from "@/components/Shell";
import type { Profile } from "@/lib/types";
import TableLabels from "@/components/TableLabels";

export default function PortalShell({ profile, serviceName, children }: { profile: Profile; serviceName: string; children: React.ReactNode }) {
  const router = useRouter();
  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }
  return (
    <div className="min-h-screen w-full">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 bg-ink px-4 py-2.5 text-white sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Mark />
          <span className="font-display text-lg font-bold tracking-tight">Accountax</span>
          <span className="hidden truncate rounded-full border border-white/15 px-3 py-0.5 text-sm text-white/75 sm:inline">{serviceName}</span>
        </div>
        <ProfileMenu profile={profile} onSignOut={signOut} />
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 pb-12 pt-6 sm:px-6 lg:px-8">{children}<TableLabels /></main>
    </div>
  );
}
