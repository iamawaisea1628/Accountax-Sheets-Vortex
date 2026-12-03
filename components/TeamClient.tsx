"use client";
import { useActionState, useState, useTransition } from "react";
import { motion } from "framer-motion";
import { Loader2, Trash2, UserPlus } from "lucide-react";
import { createManager, createServiceUser, deleteManager, updateAccess } from "@/app/(app)/team/actions";
import type { Profile } from "@/lib/types";
import { allowedMethods, METHOD_LABEL, METHODS, type Method } from "@/lib/method";

export default function TeamClient({ people, meId, services, servicesError = "" }: { people: Profile[]; meId: string; services: { id: number; name: string }[]; servicesError?: string }) {
  const [state, action, pending] = useActionState(createManager, null);
  const [sState, sAction, sPending] = useActionState(createServiceUser, null);
  const svcName = (id: number | null) => services.find((s) => s.id === id)?.name;
  const [msg, setMsg] = useState("");
  const [, start] = useTransition();

  function toggleAccess(p: Profile, m: Method) {
    const cur = allowedMethods(p);
    const next = cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m];
    if (!next.length) return setMsg("A manager needs at least one of Chime or Stripe.");
    start(async () => { const r = await updateAccess(p.id, next); setMsg(r?.message ?? ""); });
  }

  function remove(p: Profile) {
    if (!confirm(`Remove ${p.full_name || p.email}? They will no longer be able to sign in. Their past entries stay.`)) return;
    start(async () => { const r = await deleteManager(p.id); setMsg(r?.message ?? ""); });
  }

  return (
    <div className="w-full">
      <h1 className="font-display text-3xl font-bold tracking-tight">Team</h1>
      <p className="mt-1 text-sm text-ink/60">Managers enter and edit their own entries, only in the sheets you give them: Chime, Stripe or both. Admins see and change everything. Service logins see only their own portal.</p>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(320px,420px)_1fr]">
        <div className="space-y-6">
        <form action={action} className="card h-fit p-5">
          <h2 className="font-display text-lg font-bold">Add a manager</h2>
          <label className="lbl mt-4">Full name</label><input name="name" className="field" required />
          <label className="lbl mt-3">Email</label><input name="email" type="email" className="field" required />
          <label className="lbl mt-3">Password</label><input name="password" type="text" minLength={8} className="field" placeholder="At least 8 characters" required />
          <span className="lbl mt-3">Sheet Access</span>
          <div className="flex gap-4 text-sm font-semibold">
            {METHODS.map((m) => (
              <label key={m} className="flex items-center gap-2"><input type="checkbox" name="methods" value={m} defaultChecked={m === "chime"} className="h-4 w-4 accent-[#0b7f68]" /> {METHOD_LABEL[m]}</label>
            ))}
          </div>
          <button className="btn-primary mt-5 w-full" disabled={pending}>{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} Create manager</button>
          {state && <p role="status" className={`mt-3 rounded-lg px-3 py-2 text-sm ${state.ok ? "bg-brand-soft text-brand-dark" : "bg-danger/10 text-danger"}`}>{state.message}</p>}
        </form>

        <form action={sAction} className="card h-fit p-5">
          <h2 className="font-display text-lg font-bold">Add a service login</h2>
          <label className="lbl mt-4">Service</label>
          <select name="service_id" className="field" required defaultValue="">
            <option value="" disabled>{services.length ? "Choose a service" : "Add a service first"}</option>
            {services.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          {servicesError
            ? <p className="mt-2 rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">Could not load services: {servicesError}</p>
            : services.length === 0 && <p className="mt-2 text-xs text-ink/55">No services yet. Add one on the <a href="/services" className="font-semibold text-brand-dark underline">Services page</a> first (Service offices in Lists are not services).</p>}
          <label className="lbl mt-3">Contact name</label><input name="name" className="field" required />
          <label className="lbl mt-3">Email</label><input name="email" type="email" className="field" required />
          <label className="lbl mt-3">Password</label><input name="password" type="text" minLength={8} className="field" placeholder="At least 8 characters" required />
          <button className="btn-primary mt-5 w-full" disabled={sPending}>{sPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} Create service login</button>
          {sState && <p role="status" className={`mt-3 rounded-lg px-3 py-2 text-sm ${sState.ok ? "bg-brand-soft text-brand-dark" : "bg-danger/10 text-danger"}`}>{sState.message}</p>}
        </form>
        </div>

        <div className="card overflow-hidden">
          <table data-cards="lg" className="w-full border-collapse">
            <thead><tr>{["Name", "Email", "Role", "Access", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>
              {people.map((p, i) => (
                <motion.tr key={p.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.03 }}>
                  <td className="td font-semibold">{p.full_name || "—"}</td>
                  <td className="td">{p.email}</td>
                  <td className="td"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${p.role === "admin" ? "bg-ink text-white" : p.role === "service" ? "bg-gold/15 text-[#8a5f0a]" : "bg-brand-soft text-brand-dark"}`}>{p.role === "service" ? `Service · ${svcName(p.service_id) ?? "unlinked"}` : p.role}</span></td>
                  <td className="td">
                    {p.role === "admin" ? <span className="text-xs font-semibold text-ink/55">Chime · Stripe · All</span>
                      : p.role === "manager" ? (
                        <span className="inline-flex gap-1">
                          {METHODS.map((m) => {
                            const on = allowedMethods(p).includes(m);
                            return <button key={m} onClick={() => toggleAccess(p, m)} aria-pressed={on} title={on ? `Remove ${METHOD_LABEL[m]} access` : `Give ${METHOD_LABEL[m]} access`} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold transition ${on ? "bg-gradient-to-r from-[#1ccb98] to-[#0b7f68] text-white shadow-sm" : "bg-ink/5 text-ink/40 line-through hover:text-ink/70"}`}>{METHOD_LABEL[m]}</button>;
                          })}
                        </span>
                      ) : <span className="text-ink/30">–</span>}
                  </td>
                  <td className="td text-right">{p.role !== "admin" && p.id !== meId && (
                    <button aria-label={`Remove ${p.full_name}`} onClick={() => remove(p)} className="rounded-md p-1.5 text-ink/50 hover:bg-paper hover:text-danger"><Trash2 className="h-4 w-4" /></button>
                  )}</td>
                </motion.tr>
              ))}
            </tbody>
          </table>
          {msg && <p className="border-t border-rule px-4 py-3 text-sm text-ink/70">{msg}</p>}
        </div>
      </div>
    </div>
  );
}
