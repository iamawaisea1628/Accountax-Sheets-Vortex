"use client";
import { useEffect, useState } from "react";
import Papa from "papaparse";
import { motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, FileUp, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fmtDate, fmtMoney, parseAmount, parseDate } from "@/lib/format";
import { STATUSES, type EntryType } from "@/lib/types";
import { fingerprint, markExisting, type Marked } from "@/lib/dedupe";
import { METHOD_LABEL, type Method } from "@/lib/method";

type Row = Record<string, string>;
type Parsed = { entry_date: string; account_name: string; customer_name: string | null; amount: number; status: string; office: string | null; shift: string | null; manager_name: string | null; grp: string | null; remarks: string | null; account_type: string | null; order_number: string | null };

const pick = (r: Row, keys: string[]) => {
  for (const k of keys) if (r[k] !== undefined && String(r[k]).trim() !== "") return String(r[k]).trim();
  return "";
};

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

type Check = { rows: Marked<Parsed>[]; from: string; to: string; inRange: number };
type Result = { inserted: number; skippedExisting: number; skippedDb: number; noFp: boolean };

export default function ImportClient({ methods, start }: { methods: Method[]; start: Method }) {
  const [method, setMethod] = useState<Method>(start);
  const [type, setType] = useState<EntryType>("main");
  const [file, setFile] = useState("");
  const [rows, setRows] = useState<Parsed[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState<Result | null>(null);
  const [err, setErr] = useState("");
  const [check, setCheck] = useState<Check | null>(null);
  const [checking, setChecking] = useState(false);
  const [force, setForce] = useState(false);

  // Compare the file with what the sheet already holds for the same dates.
  useEffect(() => {
    if (!rows.length) { setCheck(null); return; }
    let live = true;
    setChecking(true); setCheck(null); setForce(false);
    const dates = rows.map((r) => r.entry_date).sort();
    const from = dates[0], to = dates[dates.length - 1];
    const sb = createClient();
    fetchAll((a, b) => sb.from("entries").select("entry_date,account_name,customer_name,amount,status,office,shift,order_number")
      .eq("method", method).eq("entry_type", type).gte("entry_date", from).lte("entry_date", to).order("id").range(a, b))
      .then((existing) => { if (live) setCheck({ rows: markExisting(rows, existing), from, to, inRange: existing.length }); })
      .catch((e) => { if (live) setErr(`Could not check for duplicates: ${e.message}`); })
      .finally(() => { if (live) setChecking(false); });
    return () => { live = false; };
  }, [rows, type, method]);

  function onFile(f: File | undefined) {
    if (!f) return;
    setFile(f.name); setDone(null); setErr(""); setProgress(0);
    Papa.parse<Row>(f, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""),
      complete: (res) => {
        const ok: Parsed[] = [];
        const bad: string[] = [];
        res.data.forEach((r, i) => {
          const line = i + 2;
          const date = parseDate(pick(r, ["date", "entrydate", ""]));
          const account = pick(r, ["accountname", "account"]);
          const amount = parseAmount(pick(r, ["amount"]));
          const rawStatus = pick(r, ["status"]);
          if (!date || !account || amount === null || !rawStatus) {
            if (Object.values(r).some((v) => String(v).trim())) bad.push(`Line ${line}: missing or invalid date, account, amount or status`);
            return;
          }
          const status = STATUSES.find((s) => s.toLowerCase() === rawStatus.toLowerCase()) ?? rawStatus;
          ok.push({
            entry_date: date, account_name: account, customer_name: pick(r, ["customername", "customer"]) || null, amount, status,
            office: pick(r, ["office"]) || null, shift: pick(r, ["shift"]) || null, manager_name: pick(r, ["manager"]) || null,
            grp: pick(r, ["group", "grp"]) || null, remarks: pick(r, ["remarks", "remark"]) || null,
            account_type: pick(r, ["accounttype"]) || null, order_number: pick(r, ["ordernumber", "orderno", "orderid", "order"]) || null,
          });
        });
        setRows(ok); setSkipped(bad);
      },
      error: (e) => setErr(e.message),
    });
  }

  async function run() {
    if (!check) return;
    setBusy(true); setErr(""); setProgress(0);
    const sb = createClient();
    const todo = check.rows.filter((r) => force || !r.existing);
    const offices = Array.from(new Set(todo.map((r) => r.office).filter(Boolean))) as string[];
    const shifts = Array.from(new Set(todo.map((r) => r.shift).filter(Boolean))) as string[];
    // New names are added to this method's own lists (Chime and Stripe lists are separate).
    const addTo = async (table: string, names: string[]) => {
      if (!names.length) return;
      const { error } = await sb.from(table).upsert(names.map((name) => ({ name, method })), { onConflict: "method,name", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    };
    const uniq = (xs: (string | null)[]) => Array.from(new Set(xs.filter(Boolean))) as string[];
    try {
      await addTo(type === "service" ? "service_offices" : "offices", uniq(todo.map((r) => r.office)));
      await addTo("shifts", uniq(todo.map((r) => r.shift)));
      await addTo("accounts", uniq(todo.map((r) => r.account_name)));
      if (method === "chime") await addTo("groups", uniq(todo.map((r) => r.grp)));
      if (method === "stripe") await addTo("account_types", uniq(todo.map((r) => r.account_type)));
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setErr(/method|account_types|constraint matching/i.test(msg) ? "Chime and Stripe lists need a one-time database update. Run the Stripe SQL from the chat in Supabase, then import again." : `Could not update the lists: ${msg}`);
      setBusy(false); return;
    }
    // Rows forced in on purpose get no fingerprint, so the database does not reject them.
    const payload = await Promise.all(todo.map(async ({ key, copy, existing, ...r }) => ({
      ...r, method, entry_type: type, grp: method === "stripe" ? null : r.grp,
      account_type: method === "stripe" ? r.account_type : null, order_number: method === "stripe" ? r.order_number : null,
      // Chime keeps its old fingerprints so earlier imports still count; Stripe gets its own.
      import_fp: existing ? null : await fingerprint(method === "stripe" ? `stripe-${type}` : type, key, copy),
    })));
    const BATCH = 500;
    let inserted = 0, noFp = false;
    for (let i = 0; i < payload.length; i += BATCH) {
      const chunk = payload.slice(i, i + BATCH);
      let { data, error } = await sb.from("entries")
        .upsert(chunk, { onConflict: "import_fp", ignoreDuplicates: true }).select("id");
      if (error && /import_fp/.test(error.message)) {
        // Database update not run yet: fall back to a plain insert (the check above still applies).
        noFp = true;
        ({ data, error } = await sb.from("entries").insert(chunk.map(({ import_fp: _fp, ...r }) => r)).select("id"));
      }
      if (error) { setErr(`Stopped after ${inserted} rows: ${error.message}`); setBusy(false); return; }
      inserted += data?.length ?? 0;
      setProgress(Math.min(payload.length, i + BATCH));
    }
    setDone({ inserted, skippedExisting: check.rows.length - todo.length, skippedDb: todo.length - inserted, noFp });
    setRows([]); setBusy(false);
  }

  const total = rows.reduce((s, r) => s + r.amount, 0);
  const dupes = check?.rows.filter((r) => r.existing) ?? [];
  const toImport = force ? rows.length : rows.length - dupes.length;

  return (
    <div className="w-full">
      <h1 className="font-display text-3xl font-bold tracking-tight">Import CSV</h1>
      <p className="mt-1 max-w-2xl text-sm text-ink/60">
        Upload this month's entries. Rows already in the sheet are skipped automatically. Chime columns: Date, Account Name, Customer Name, Amount, Status, Office, Shift, Manager, Group, Remarks. Stripe columns: Date, Account Name, Account Type, Order Number, Customer Name, Amount, Status, Shift, Office, Manager, Remarks. Rows without a date or amount, like section titles, are skipped.
      </p>

      <div className="card mt-6 p-5">
        <div className="flex flex-wrap items-end gap-4">
          {methods.length > 1 && (
            <div>
              <label className="lbl">Sheet</label>
              <select className="field w-36" value={method} onChange={(e) => setMethod(e.target.value as Method)}>
                {methods.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="lbl">Import into</label>
            <select className="field w-44" value={type} onChange={(e) => setType(e.target.value as EntryType)}>
              <option value="main">Main entries</option>
              <option value="service">Service entries</option>
            </select>
          </div>
          <label className="btn-ghost cursor-pointer">
            <FileUp className="h-4 w-4" /> {file || "Choose CSV file"}
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
        </div>

        {rows.length > 0 && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-6">
            <p className="text-sm"><span className="font-semibold tnum">{rows.length.toLocaleString()}</span> Rows ready · Net amount <span className="font-semibold tnum">{fmtMoney(total)}</span>{skipped.length > 0 && <> · <span className="text-gold font-semibold">{skipped.length} Skipped</span></>}</p>
            <div className="mt-3 overflow-x-auto rounded-lg border border-rule">
              <table className="w-full border-collapse">
                <thead><tr>{["Date", "Account", "Customer", "Amount", "Status", "Office", "Shift", "Manager"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
                <tbody>{rows.slice(0, 8).map((r, i) => (
                  <tr key={i}><td className="td tnum">{fmtDate(r.entry_date)}</td><td className="td">{r.account_name}</td><td className="td">{r.customer_name}</td><td className="td tnum">{fmtMoney(r.amount)}</td><td className="td">{r.status}</td><td className="td">{r.office}</td><td className="td">{r.shift}</td><td className="td">{r.manager_name}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-ink/55">Showing the first 8 rows. Rows already in the sheet are found and skipped before importing.</p>

            {checking && <p className="mt-4 flex items-center gap-2 text-sm text-ink/60"><Loader2 className="h-4 w-4 animate-spin" /> Checking for rows already in the sheet…</p>}
            {check && check.inRange > 0 && (
              <div role="status" className="mt-4 rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-sm">
                <p className="flex items-start gap-2 font-semibold">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                  <span>
                    The {METHOD_LABEL[method]} {type === "service" ? "Service" : "Main"} sheet already has {check.inRange.toLocaleString()} entries between {fmtDate(check.from)} and {fmtDate(check.to)}.
                    {dupes.length > 0
                      ? ` ${dupes.length.toLocaleString()} of the rows in this file (${fmtMoney(dupes.reduce((s, r) => s + r.amount, 0))}) are already there and will be skipped.`
                      : " None of the rows in this file match them, so all rows will be added."}
                  </span>
                </p>
                {dupes.length > 0 && (
                  <label className="mt-2 flex items-center gap-2 pl-6 text-xs text-ink/70">
                    <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} />
                    Import the matching rows anyway (only if they really are separate entries)
                  </label>
                )}
              </div>
            )}

            <button className="btn-primary mt-4" onClick={run} disabled={busy || checking || !check || toImport === 0}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {check && toImport === 0 ? "Nothing new to import" : `Import ${toImport.toLocaleString()} rows`}
            </button>
            {busy && (
              <div className="mt-3 h-2 w-full max-w-md overflow-hidden rounded-full bg-rule">
                <motion.div className="h-full bg-brand" animate={{ width: `${(progress / Math.max(1, toImport)) * 100}%` }} />
              </div>
            )}
          </motion.div>
        )}

        {skipped.length > 0 && (
          <ul className="mt-4 space-y-1 text-xs text-ink/60">
            {skipped.slice(0, 5).map((s) => <li key={s}>{s}</li>)}
            {skipped.length > 5 && <li>…and {skipped.length - 5} more</li>}
          </ul>
        )}
        {err && <p role="alert" className="mt-4 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{err}</p>}
        {done !== null && (
          <motion.p initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="mt-5 flex items-center gap-2 rounded-lg bg-brand-soft px-3 py-2 text-sm font-semibold text-brand-dark">
            <CheckCircle2 className="h-4 w-4" /> Imported {done.inserted.toLocaleString()} rows.
            {done.skippedExisting + done.skippedDb > 0 && ` Skipped ${(done.skippedExisting + done.skippedDb).toLocaleString()} already in the sheet.`} Open the entry sheet to check them.
          </motion.p>
        )}
        {done?.noFp && (
          <p className="mt-2 text-xs text-ink/55">Tip: run the duplicate-protection SQL in Supabase to also block duplicates at the database level.</p>
        )}
      </div>
    </div>
  );
}
