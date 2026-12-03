"use client";
import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { officeBalances, monthRange } from "@/lib/balances";
import { fmtMoney } from "@/lib/format";
import { currentShift, pkNow } from "@/lib/shift";
import { METHOD_LABEL, type MethodView } from "@/lib/method";
import type { EntryType } from "@/lib/types";
import { useStatuses } from "@/lib/useStatuses";

type Raw = { office: string | null; status: string; amount: number; method: string };
type Filter = { from: string; to: string; shift?: string };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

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

/** One office table: Office | Balance | Deposit | Redeem, total on top like the sheet. */
function OfficeTable({ view, type, filter, offices, children }: { view: MethodView; type: EntryType; filter: Filter; offices: string[]; children?: React.ReactNode }) {
  const sb = useMemo(() => createClient(), []);
  const [raw, setRaw] = useState<Raw[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  // Only statuses that count as Deposit or Redeem (Lists page, "Counts As") are added up here.
  const { defs, kindOf, ready } = useStatuses(view);
  const names = useMemo(() => Array.from(new Set(defs.filter((d) => d.kind === "deposit" || d.kind === "redeem").map((d) => d.name))), [defs]);
  const namesKey = names.join("\u0001");

  useEffect(() => {
    if (!ready) return;
    let live = true;
    setLoading(true); setErr("");
    fetchAll((a, b) => {
      let q = sb.from("entries").select("office,status,amount,method").eq("entry_type", type).in("status", namesKey.split("\u0001"))
        .gte("entry_date", filter.from).lte("entry_date", filter.to).order("id").range(a, b);
      if (view !== "all") q = q.eq("method", view);
      if (filter.shift) q = q.eq("shift", filter.shift);
      return q;
    })
      .then((d) => { if (live) setRaw(d as Raw[]); })
      .catch((e) => { if (live) setErr(e instanceof Error ? e.message : "Could not load balances."); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [sb, view, type, filter.from, filter.to, filter.shift, ready, namesKey]);

  const { rows, total } = useMemo(() => officeBalances(raw, offices, kindOf), [raw, offices, kindOf]);
  const title = type === "main" ? "Main Offices" : "Service Offices";

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-rule bg-[#fafcfa] p-4">
        <h2 className="font-display text-lg font-bold">{title}{loading && <Loader2 className="ml-2 inline h-4 w-4 animate-spin text-ink/40" />}</h2>
        {children}
      </div>
      {err && <p role="alert" className="m-4 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{err}</p>}
      <div className="max-h-[60vh] overflow-auto">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className="th sticky top-0 z-10">Office</th>
            <th className="th sticky top-0 z-10 text-right">Balance</th>
            <th className="th sticky top-0 z-10 text-right">Deposit</th>
            <th className="th sticky top-0 z-10 text-right">Redeem</th>
          </tr></thead>
          <tbody className={loading ? "opacity-50 transition" : "transition"}>
            <tr className="total-row">
              <td className="td">Total</td>
              <td className={`td tnum text-right ${total.balance < 0 ? "text-danger" : ""}`}>{fmtMoney(total.balance)}</td>
              <td className="td tnum text-right">{fmtMoney(total.deposit)}</td>
              <td className="td tnum text-right">{fmtMoney(total.redeem)}</td>
            </tr>
            {rows.map((r) => (
              <tr key={r.office} className="transition-colors hover:bg-[#f2f8f4]">
                <td className="td font-semibold">{r.office}</td>
                <td className={`td tnum text-right font-semibold ${r.balance < 0 ? "text-danger" : r.balance > 0 ? "text-brand-dark" : ""}`}>{cell(r.balance)}</td>
                <td className="td tnum text-right">{cell(r.deposit)}</td>
                <td className="td tnum text-right">{cell(r.redeem)}</td>
              </tr>
            ))}
            {!loading && rows.length === 0 && <tr><td colSpan={4} className="px-4 py-10 text-center text-sm text-ink/55">No offices yet. Add them on the Lists page.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Date + Shift picker for one shift table (the sheet keeps a separate one for Main and Service). */
function ShiftPick({ value, onChange, shifts }: { value: { date: string; shift: string }; onChange: (v: { date: string; shift: string }) => void; shifts: string[] }) {
  return (
    <div className="flex items-end gap-2">
      <div><label className="lbl">Date</label><input type="date" className="field py-1.5" value={value.date} onChange={(e) => onChange({ ...value, date: e.target.value })} /></div>
      <div><label className="lbl">Shift</label>
        <select className="field py-1.5" value={value.shift} onChange={(e) => onChange({ ...value, shift: e.target.value })}>
          <option value="">All shifts</option>{shifts.map((s) => <option key={s}>{s}</option>)}
        </select></div>
    </div>
  );
}

export default function BalancesClient({ view, offices, serviceOffices, shifts }: { view: MethodView; offices: string[]; serviceOffices: string[]; shifts: string[] }) {
  const now = pkNow();
  const [month, setMonth] = useState(now.date.slice(0, 7));
  const start = { date: now.date, shift: currentShift(shifts) };
  const [mainShift, setMainShift] = useState(start);
  const [svcShift, setSvcShift] = useState(start);
  const range = monthRange(month);
  const monthName = `${MONTHS[+month.slice(5, 7) - 1]} ${month.slice(0, 4)}`;
  const day = (v: { date: string; shift: string }): Filter => ({ from: v.date, to: v.date, shift: v.shift || undefined });

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">{METHOD_LABEL[view]} Balances</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink/60">Deposit and Redeem per office from the entry sheet. Balance = Deposit − Redeem. Same as the Balance tab in your sheet.</p>
        </div>
        <div><label className="lbl">Month</label><input type="month" className="field" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>
      </div>

      <h2 className="mt-6 font-display text-xl font-bold">{monthName}</h2>
      <div className="mt-3 grid gap-6 xl:grid-cols-2">
        <OfficeTable view={view} type="main" filter={range} offices={offices} />
        <OfficeTable view={view} type="service" filter={range} offices={serviceOffices} />
      </div>

      <h2 className="mt-8 font-display text-xl font-bold">By Date And Shift</h2>
      <div className="mt-3 grid gap-6 xl:grid-cols-2">
        <OfficeTable view={view} type="main" filter={day(mainShift)} offices={offices}>
          <ShiftPick value={mainShift} onChange={setMainShift} shifts={shifts} />
        </OfficeTable>
        <OfficeTable view={view} type="service" filter={day(svcShift)} offices={serviceOffices}>
          <ShiftPick value={svcShift} onChange={setSvcShift} shifts={shifts} />
        </OfficeTable>
      </div>
    </div>
  );
}
