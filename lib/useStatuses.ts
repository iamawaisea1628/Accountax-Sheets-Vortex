"use client";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { DEFAULT_STATUSES, isKind, makeKindOf, type StatusDef } from "@/lib/status";
import type { MethodView } from "@/lib/method";

/**
 * Loads the statuses from the Lists page for a method ("all" loads both).
 * Until the statuses table exists in the database, the built-in list is used, so nothing breaks.
 */
export function useStatuses(view: MethodView | null) {
  const sb = useMemo(() => createClient(), []);
  const [defs, setDefs] = useState<StatusDef[]>(() => DEFAULT_STATUSES.map((d) => ({ ...d, active: true })));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    let q = sb.from("statuses").select("name,kind,method,active").order("id");
    if (view && view !== "all") q = q.eq("method", view);
    q.then(({ data, error }) => {
      if (!live) return;
      if (!error && data && data.length) {
        setDefs((data as { name: string; kind: string; method: string; active: boolean }[])
          .map((d) => ({ name: d.name, kind: isKind(d.kind) ? d.kind : "none", method: d.method, active: d.active })));
      }
      setReady(true);
    });
    return () => { live = false; };
  }, [sb, view]);
  const kindOf = useMemo(() => makeKindOf(defs), [defs]);
  const uniq = (xs: string[]) => Array.from(new Set(xs));
  /** Names for the entry form (hidden ones left out). */
  const active = useMemo(() => uniq(defs.filter((d) => d.active !== false).map((d) => d.name)), [defs]);
  /** Every name, for filters. */
  const all = useMemo(() => uniq(defs.map((d) => d.name)), [defs]);
  return { defs, kindOf, active, all, ready };
}
