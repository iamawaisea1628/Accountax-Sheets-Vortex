"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Eye, EyeOff, Loader2, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import Tabs from "@/components/Tabs";
import { METHOD_LABEL, type Method } from "@/lib/method";

type Item = { id: number; name: string; active: boolean };
const LISTS: Record<string, { label: string; one: string; hint: string; only?: Method }> = {
  accounts: { label: "Accounts", one: "account", hint: "Shown as suggestions when entering Account name. Entries must use a name from this list, so typos can't split an account in two." },
  offices: { label: "Main offices", one: "office", hint: "Shown in the Office dropdown on the Main sheet and in its filters." },
  service_offices: { label: "Service offices", one: "service office", hint: "Shown in the Office dropdown on the Service sheet, and used when you link a service on the Services page. Service-sheet entries with the office \"Unconfirmed\" are counted in the Unconfirmed column on Shift closing, so keep that exact name." },
  shifts: { label: "Shifts", one: "shift", hint: "Shown in the Shift dropdown. Shifts are ordered as created, and Shift closing uses that order to find the previous shift." },
  groups: { label: "Groups", one: "group", hint: "Shown as suggestions in the Group field.", only: "chime" },
  account_types: { label: "Account types", one: "account type", hint: "Shown in the Account Type dropdown on the Stripe sheet, for example Stripe, Venmo, Zelle, Apple Pay, Square.", only: "stripe" },
};

export default function ListsClient({ isAdmin, methods, start }: { isAdmin: boolean; methods: Method[]; start: Method }) {
  const sb = useMemo(() => createClient(), []);
  // Chime and Stripe keep separate lists. Each tab shows and adds only its own items.
  const [method, setMethod] = useState<Method>(start);
  const [tab, setTab] = useState("accounts");
  const tabs = Object.entries(LISTS).filter(([, v]) => !v.only || v.only === method);
  useEffect(() => { if (LISTS[tab].only && LISTS[tab].only !== method) setTab("accounts"); }, [method, tab]);
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [edit, setEdit] = useState<{ id: number; name: string } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const L = LISTS[tab];
  // Renaming also updates every entry (and saved closing, or linked service) that uses the old name.
  const canRename = isAdmin;

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await sb.from(tab).select("id,name,active").eq("method", method).order(tab === "shifts" ? "id" : "name").limit(5000);
    if (error) setMsg({ ok: false, text: /method|account_types/.test(error.message) ? "Chime and Stripe lists need a one-time database update. Run the Stripe SQL from the chat in Supabase, then reload." : error.message });
    else setItems((data ?? []) as Item[]);
    setLoading(false);
  }, [sb, tab, method]);
  useEffect(() => { setItems([]); setMsg(null); setQ(""); setText(""); setEdit(null); load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const have = new Set(items.map((i) => i.name.toLowerCase()));
    const fresh = Array.from(new Set(text.split("\n").map((s) => s.trim()).filter(Boolean))).filter((n) => !have.has(n.toLowerCase()));
    if (fresh.length === 0) return setMsg({ ok: false, text: text.trim() ? "Those names are already in the list." : `Type or paste at least one ${L.one} name.` });
    setAdding(true);
    const { error } = await sb.from(tab).insert(fresh.map((name) => ({ name, method })));
    setAdding(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setText("");
    setMsg({ ok: true, text: `Added ${fresh.length} ${fresh.length === 1 ? L.one : L.one + "s"}.` });
    load();
  }

  async function toggle(i: Item) {
    const { error } = await sb.from(tab).update({ active: !i.active }).eq("id", i.id);
    if (error) return setMsg({ ok: false, text: error.message });
    setItems((p) => p.map((x) => (x.id === i.id ? { ...x, active: !x.active } : x)));
  }

  async function remove(i: Item) {
    if (!confirm(`Delete "${i.name}" from the list? Old entries keep this name. If it was used before, hiding it is safer.`)) return;
    const { error } = await sb.from(tab).delete().eq("id", i.id);
    if (error) return setMsg({ ok: false, text: error.message });
    setItems((p) => p.filter((x) => x.id !== i.id));
  }

  async function rename(e: React.FormEvent) {
    e.preventDefault();
    if (!edit) return;
    const old = items.find((x) => x.id === edit.id);
    const name = edit.name.trim();
    if (!old || name === old.name) return setEdit(null);
    if (!name) return setMsg({ ok: false, text: "Type the new name." });
    if (!confirm(`Rename "${old.name}" to "${name}"? Every past ${METHOD_LABEL[method]} entry${(tab === "accounts" || tab === "shifts") && method === "chime" ? " and saved closing" : tab === "service_offices" ? " and linked service" : ""} using "${old.name}" will change to the new name.`)) return;
    setRenaming(true);
    const { error } = await sb.rpc("rename_list_item", { p_list: tab, p_id: edit.id, p_new: name });
    setRenaming(false);
    if (error) {
      const missing = error.code === "PGRST202" || /could not find the function|does not exist/i.test(error.message);
      return setMsg({ ok: false, text: missing ? "Renaming needs a one-time database update. Run the rename SQL from the chat, then try again." : error.message });
    }
    setEdit(null);
    setMsg({ ok: true, text: `Renamed "${old.name}" to "${name}". Past entries now use the new name.` });
    load();
  }

  const shown = items.filter((i) => i.name.toLowerCase().includes(q.trim().toLowerCase()));
  const activeCount = items.filter((i) => i.active).length;

  return (
    <div className="w-full">
      <h1 className="font-display text-3xl font-bold tracking-tight">Lists</h1>
      <p className="mt-1 max-w-2xl text-sm text-ink/60">The dropdowns used on the entry sheet. Chime and Stripe each have their own lists. Add new names, or hide old ones so they stop appearing. Past entries are never changed.</p>
      {methods.length > 1 && <div className="mt-5"><Tabs id="lists-method" value={method} onChange={(v) => setMethod(v as Method)} tabs={methods.map((m) => ({ id: m, label: `${METHOD_LABEL[m]} Lists` }))} /></div>}
      <div className="mt-3"><Tabs id="lists" value={tab} onChange={setTab} tabs={tabs.map(([id, v]) => ({ id, label: v.label }))} /></div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(300px,400px)_1fr]">
        <form onSubmit={add} className="card h-fit p-5">
          <h2 className="font-display text-lg font-bold">Add to {METHOD_LABEL[method]} {L.label}</h2>
          <p className="mt-1 text-xs text-ink/55">{L.hint}</p>
          <label className="lbl mt-4">One {L.one} per line</label>
          <textarea className="field min-h-[110px]" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste a whole list from Google Sheets, or type one name" />
          <button className="btn-primary mt-4 w-full" disabled={adding}>{adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add</button>
          {msg && <p role="status" className={`mt-3 rounded-lg px-3 py-2 text-sm font-semibold ${msg.ok ? "bg-brand-soft text-brand-dark" : "bg-danger/10 text-danger"}`}>{msg.text}</p>}
        </form>

        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule p-4">
            <p className="tnum text-sm text-ink/65">{items.length} Total · {activeCount} Showing in dropdowns · {items.length - activeCount} Hidden{loading && " · Loading…"}</p>
            <div className="relative w-full sm:w-64"><Search className="absolute left-3 top-2.5 h-4 w-4 text-ink/40" /><input className="field pl-9" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          </div>
          <div className="max-h-[70vh] overflow-auto">
            <table className="w-full border-collapse">
              <thead><tr><th className="th sticky top-0">Name</th><th className="th sticky top-0">Status</th><th className="th sticky top-0" /></tr></thead>
              <tbody>
                {shown.map((i) => (
                  <tr key={i.id} className="transition-colors hover:bg-[#f2f8f4]">
                    <td className={`td font-semibold ${i.active ? "" : "text-ink/40 line-through"}`}>
                      {edit?.id === i.id ? (
                        <form onSubmit={rename} className="flex items-center gap-1">
                          <input autoFocus aria-label={`New name for ${i.name}`} className="field py-1.5" value={edit.name} onChange={(e) => setEdit({ id: i.id, name: e.target.value })} onKeyDown={(e) => { if (e.key === "Escape") setEdit(null); }} />
                          <button aria-label="Save new name" className="rounded-md p-2 text-brand-dark hover:bg-white" disabled={renaming}>{renaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}</button>
                          <button type="button" aria-label="Cancel rename" onClick={() => setEdit(null)} className="rounded-md p-2 text-ink/45 hover:bg-white"><X className="h-4 w-4" /></button>
                        </form>
                      ) : i.name}
                    </td>
                    <td className="td"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${i.active ? "bg-brand-soft text-brand-dark" : "bg-ink/10 text-ink/60"}`}>{i.active ? "Showing" : "Hidden"}</span></td>
                    <td className="td text-right">
                      <button onClick={() => toggle(i)} className="btn-ghost !px-3 !py-1.5">{i.active ? <><EyeOff className="h-4 w-4" /> Hide</> : <><Eye className="h-4 w-4" /> Show</>}</button>
                      {canRename && <button aria-label={`Rename ${i.name}`} onClick={() => { setMsg(null); setEdit({ id: i.id, name: i.name }); }} className="ml-1 rounded-md p-2 text-ink/45 hover:bg-white hover:text-ink"><Pencil className="h-4 w-4" /></button>}
                      {isAdmin && <button aria-label={`Delete ${i.name}`} onClick={() => remove(i)} className="ml-1 rounded-md p-2 text-ink/45 hover:bg-white hover:text-danger"><Trash2 className="h-4 w-4" /></button>}
                    </td>
                  </tr>
                ))}
                {!loading && shown.length === 0 && <tr><td colSpan={3} className="px-4 py-12 text-center text-sm text-ink/55">{items.length === 0 ? "Nothing here yet. Add the first one." : "No matches."}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
