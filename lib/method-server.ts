import { cookies } from "next/headers";
import { METHOD_COOKIE, resolveView, type MethodView } from "./method";

/** The Chime / Stripe / All view picked in the header, checked against what this person may open. */
export async function currentView(p: { role: string; methods?: string[] | null }): Promise<MethodView> {
  const store = await cookies();
  return resolveView(store.get(METHOD_COOKIE)?.value, p);
}
