// Payment methods. Chime and Stripe each have their own entries and their own lists.
// The admin decides on the Team page which methods each manager can open.
export type Method = "chime" | "stripe";
/** What the header switch can show. "all" (Chime and Stripe together) is for admins only. */
export type MethodView = Method | "all";

export const METHODS: Method[] = ["chime", "stripe"];
export const METHOD_LABEL: Record<MethodView, string> = { chime: "Chime", stripe: "Stripe", all: "All" };
export const METHOD_COOKIE = "ax_method";

type Who = { role: string; methods?: string[] | null };

/** Methods this person may open. Admins open both; others default to Chime until the admin sets access. */
export function allowedMethods(p: Who): Method[] {
  if (p.role === "admin") return [...METHODS];
  const list = (p.methods ?? []).filter((m): m is Method => (METHODS as string[]).includes(m));
  return list.length ? METHODS.filter((m) => list.includes(m)) : ["chime"];
}

/** Views offered in the header switch. */
export function allowedViews(p: Who): MethodView[] {
  const m: MethodView[] = allowedMethods(p);
  return p.role === "admin" ? [...m, "all"] : m;
}

/** The view to show, from the saved cookie, falling back to the first allowed one. */
export function resolveView(saved: string | undefined, p: Who): MethodView {
  const views = allowedViews(p);
  return views.find((v) => v === saved) ?? views[0];
}
