"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Lock, Save } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { addEntry, balanceOf, differenceOf, emptySums, r2, type Sums } from "@/lib/closing";
import { fmtMoney, parseAmount } from "@/lib/format";
import { currentShift, pkNow } from "@/lib/shift";
import type { Profile } from "@/lib/types";
import { useStatuses } from "@/lib/useStatuses";

type Row = { account: string; sums: Sums; prev: number; saved: boolean };

const COLS: [keyof Sums, string][] = [
  ["opening", "Opening"], ["deposit", "Deposit Main"], ["redeem", "Redeem Main"], ["depositService", "Deposit-Service"],
  ["redeemService", "Redeem-Service"], ["withdraw", "Withdraw"], ["transfer", "Transfer"], ["ads", "Ads"],
  ["other", "Other Transaction"], ["unconfirmed", "Unconfirmed"], ["writtenOff", "Written Off"], ["outdoorIn", "Outdoor In"], ["outdoorOut", "Outdoor Out"],
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchAll(make: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: { message: string } | null }>) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const cell = (n: number) => (n === 0 ? <span className="text-ink/25">–</span> : fmtMoney(n));

export default function ClosingClient({ profile, shifts }: { profile: Profile; shifts: string[] }) {
  const sb = useMemo(() => createClient(), []);
  const [date, setDate] = useState(() => pkNow().date);
  const [shift, setShift] = useState(() => currentShift(shifts));
  const [rows, setRows] = useState<Row[]>([]);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  // Each status counts toward the column its "Counts As" names on the Lists page.
  const { kindOf, ready } = useStatuses("chime");

  const load = useCallback(async (keepMessages = false) => {
    if (!shift || !ready) return;
    setLoading(true);
    if (!keepMessages) { setErr(""); setNote(""); }
    try {
      const entries = await fetchAll((a, b) =>
        sb.from("entries").select("account_name,entry_type,status,amount,office").eq("method", "chime").eq("entry_date", date).eq("shift", shift).order("id").range(a, b));
      const saved = await fetchAll((a, b) =>
        sb.from("closings").select("account_name,closing").eq("closing_date", date).eq("shift", shift).order("id").range(a, b));
      const hist = await fetchAll((a, b) =>
        sb.from("closings").select("closing_date,shift,account_name,closing").lte("closing_date", date)
          .order("closing_date", { ascending: false }).order("id", { ascending: false }).range(a, b));

      // Last closing before this shift = the latest saved closing by (date, shift order)
      const cur = shifts.indexOf(shift);
      const best = new Map<string, { d: string; i: number; v: number }>();
      for (const h of hist) {
        const i = shifts.indexOf(h.shift);
        const before = h.closing_date < date || (h.closing_date === date && i < cur);
        if (!before) continue;
        const b = best.get(h.account_name);
        if (!b || h.closing_date > b.d || (h.closing_date === b.d && i > b.i)) best.set(h.account_name, { d: h.closing_date, i, v: Number(h.closing) });
      }
      const prevMap = new Map<string, number>(Array.from(best.entries()).map(([k, b]) => [k, b.v]));

      const sums = new Map<string, Sums>();
      for (const e of entries) {
        if (!sums.has(e.account_name)) sums.set(e.account_name, emptySums());
        addEntry(sums.get(e.account_name)!, e, kindOf(e.status, "chime"));
      }
      const savedMap = new Map<string, number>(saved.map((s) => [s.account_name as string, Number(s.closing)]));
      for (const a of savedMap.keys()) if (!sums.has(a)) sums.set(a, emptySums());
      // Carry over: accounts with a balance from the previous shift appear even with no entries today
      for (const [a, v] of prevMap) if (Math.abs(v) > 0.005 && !sums.has(a)) sums.set(a, emptySums());

      const list: Row[] = Array.from(sums.keys()).sort((x, y) => x.localeCompare(y))
        .map((account) => ({ account, sums: sums.get(account)!, prev: prevMap.get(account) ?? 0, saved: savedMap.has(account) }));
      setRows(list);
      setInputs(Object.fromEntries(Array.from(savedMap.entries()).map(([k, v]) => [k, String(v)])));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load this shift.");
    }
    setLoading(false);
  }, [sb, date, shift, shifts, ready, kindOf]);
  useEffect(() => { load(); }, [load]);

  const calc = rows.map((r) => {
    const balance = balanceOf(r.sums);
    const closing = parseAmount(inputs[r.account]);
    const net = closing === null && r.sums.unconfirmed === 0 ? null : r2((closing ?? 0) + r.sums.unconfirmed);
    const diff = closing === null ? null : differenceOf(closing, r.prev, balance);
    // Until a closing is typed, show how far off an empty (0) closing would be, so the gap is visible in red.
    const shownDiff = diff ?? differenceOf(0, r.prev, balance);
    return { ...r, balance, closing, net, diff, shownDiff };
  });
  const entered = calc.filter((r) => r.closing !== null);
  const totalBalance = r2(calc.reduce((s, r) => s + r.balance, 0));
  const totalDiff = r2(entered.reduce((s, r) => s + (r.diff ?? 0), 0));
  const off = entered.filter((r) => Math.abs(r.diff ?? 0) > 0.005).length;
  // Once any closing is saved for this date and shift, the shift is submitted and locked.
  const locked = rows.some((r) => r.saved);
  const missing = calc.length - entered.length;

  async function save() {
    if (locked) return;
    const warn = missing > 0 ? `\n\n${missing} account${missing === 1 ? " has" : "s have"} no closing typed and cannot be added later.` : "";
    if (!window.confirm(`Submit closings for ${shift}? After this the shift is locked and cannot be submitted again.${warn}`)) return;
    setSaving(true); setErr(""); setNote("");
    const payload = entered.map((r) => ({
      closing_date: date, shift, account_name: r.account, opening: r.prev, closing: r.closing!, balance: r.balance,
      difference: r.diff!, sums: r.sums, manager_id: profile.id, manager_name: profile.full_name,
    }));
    const { error } = await sb.from("closings").upsert(payload, { onConflict: "closing_date,shift,account_name" });
    setSaving(false);
    if (error) {
      const blocked = error.code === "42501" || /row-level security|permission/i.test(error.message);
      const isLocked = /locked/i.test(error.message);
      const noTable = error.code === "42P01" || /does not exist|schema cache/i.test(error.message);
      return setErr(
        isLocked ? "This shift was already submitted and is locked. Reload to see the saved closings."
        : blocked ? "The database refused this save (missing permission for closings). Run the closings repair SQL from the chat, then try again."
        : noTable ? "The closings table is missing. Run the closings repair SQL from the chat, then try again."
        : `Save failed: ${error.message}`
      );
    }
    setNote(`Saved ${payload.length} closing${payload.length === 1 ? "" : "s"} for ${shift}. This shift is now locked. The closings become the opening for the next shift.`);
    await load(true);
  }

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Shift closing <span className="ml-1 align-middle rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand-dark">Chime</span></h1>
          <p className="mt-1 max-w-2xl text-sm text-ink/60">Totals come from the Chime entry sheet. Type the real closing balance for each account; Difference should be zero. Stripe has no shift closing.</p>
        </div>
        <div className="flex items-end gap-3">
          <div><label className="lbl">Date</label><input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div><label className="lbl">Shift</label>
            <select className="field" value={shift} onChange={(e) => setShift(e.target.value)}>{shifts.map((s) => <option key={s}>{s}</option>)}</select></div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink/70 tnum">
          {rows.length} {rows.length === 1 ? "Account" : "Accounts"} · Balance {fmtMoney(totalBalance)} · {entered.length} Closings typed
          {entered.length > 0 && off > 0 && <span className="font-semibold text-danger"> · {off} With a difference ({fmtMoney(totalDiff)})</span>}
        </p>
        {locked ? (
          <span className="inline-flex items-center gap-2 rounded-lg bg-ink/10 px-3 py-2 text-sm font-semibold text-ink/70"><Lock className="h-4 w-4" /> Submitted · Locked</span>
        ) : (
          <button className="btn-primary" onClick={save} disabled={saving || entered.length === 0}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save closings
          </button>
        )}
      </div>
      {err && <p role="alert" className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{err}</p>}
      {note && <p role="status" className="mt-3 rounded-lg bg-brand-soft px-3 py-2 text-sm font-semibold text-brand-dark">{note}</p>}

      <div className="card mt-4 overflow-hidden">
        <div className="overflow-x-auto">
          <table data-cards="2xl" className="w-full border-collapse">
            <thead><tr>
              <th className="th sticky left-0 z-10">Account</th>
              <th className="th text-right">Net</th>
              <th className="th text-right">Opening</th>
              <th className="th text-right">Closing</th>
              <th className="th text-right">Difference</th>
              <th className="th text-right">Balance</th>
              {COLS.map(([, l]) => <th key={l} className="th text-right">{l}</th>)}
            </tr></thead>
            <tbody className={loading ? "opacity-50 transition" : "transition"}>
              {calc.map((r) => {
                const bad = r.diff !== null && Math.abs(r.diff) > 0.005;
                return (
                  <tr key={r.account} className={`transition-colors hover:bg-[#f2f8f4] ${bad ? "bg-danger/[.04]" : ""}`}>
                    <td className="td sticky left-0 bg-white font-semibold">{r.account}{r.saved && <span className="ml-2 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-dark">Saved</span>}</td>
                    <td className="td tnum text-right">{r.net === null ? <span className="text-ink/25">–</span> : fmtMoney(r.net)}</td>
                    <td className="td tnum text-right">{fmtMoney(r.prev)}</td>
                    <td className="td w-36"><input inputMode="decimal" className="field tnum py-1.5 text-right disabled:bg-ink/5 disabled:text-ink/60" placeholder={locked ? "–" : "0.00"} disabled={locked} value={inputs[r.account] ?? ""} onChange={(e) => setInputs((p) => ({ ...p, [r.account]: e.target.value }))} /></td>
                    <td className={`td tnum text-right font-semibold ${r.diff === null || bad ? "text-danger" : "text-brand-dark"}`} title={r.diff === null ? "Closing not entered yet" : undefined}>{fmtMoney(r.diff === null || bad ? r.shownDiff : 0)}</td>
                    <td className="td tnum text-right font-semibold">{fmtMoney(r.balance)}</td>
                    {COLS.map(([k]) => <td key={k} className="td tnum text-right">{cell(r.sums[k])}</td>)}
                  </tr>
                );
              })}
              {!loading && calc.length === 0 && (
                <tr><td colSpan={6 + COLS.length} className="px-4 py-14 text-center text-sm text-ink/55">No entries or carried-over balances for this date and shift. Add entries on the entry sheet, or pick another date or shift.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
