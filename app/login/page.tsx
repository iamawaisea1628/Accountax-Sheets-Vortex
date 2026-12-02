"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Mark } from "@/components/Shell";

const demo = [
  ["Opening", "Main account", "+ 1,240.00"],
  ["Deposit", "Morning shift", "+ 320.00"],
  ["Redeem", "Evening shift", "– 95.50"],
  ["Deposit", "Service desk", "+ 60.00"],
];


export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const { error } = await createClient().auth.signInWithPassword({ email, password });
    if (error) {
      setBusy(false);
      setErr("That email and password don't match. Check them and try again.");
      return;
    }
    router.replace("/entries");
    router.refresh();
  }

  return (
    <div className="grid min-h-screen w-full lg:grid-cols-[1.15fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-ink p-12 text-white lg:flex">
        {/* Ledger paper: ruled lines and a margin rule */}
        <div aria-hidden className="absolute inset-0 opacity-[0.06]" style={{ backgroundImage: "linear-gradient(#fff 1px,transparent 1px)", backgroundSize: "100% 44px" }} />
        <div aria-hidden className="absolute inset-y-0 left-[4.5rem] w-px bg-[#3fd3a0]/25" />

        <div className="relative flex items-center gap-3"><Mark className="h-9 w-9" /><span className="font-display text-2xl font-bold tracking-tight">Accountax</span></div>

        <div className="relative max-w-xl">
          <h1 className="font-display text-5xl font-extrabold leading-[1.05] tracking-tight">
            Every entry in one ledger.
          </h1>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-white/65">
            Enter once. Closings and summaries are built from the same rows, so the numbers always agree.
          </p>

          <div className="mt-10 rounded-xl border border-white/10 bg-white/[.04] p-2">
            {demo.map((r, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.25 + i * 0.28, duration: 0.5, ease: "easeOut" }}
                className="grid grid-cols-[90px_1fr_auto] items-center gap-4 border-b border-white/10 px-4 py-3 last:border-0"
              >
                <span className="text-sm font-semibold text-[#7fe6c1]">{r[0]}</span>
                <span className="text-sm text-white/75">{r[1]}</span>
                <span className={`tnum text-right text-sm font-semibold ${r[2].startsWith("–") ? "text-[#ff9d92]" : ""}`}>{r[2]}</span>
              </motion.div>
            ))}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.25 + demo.length * 0.28 + 0.2 }}
              className="mx-4 flex items-center justify-between border-t border-white/25 py-3"
            >
              <span className="text-sm text-white/65">Balance</span>
              <span className="tnum border-b-[3px] border-double border-[#3fd3a0] pb-0.5 font-display text-xl font-bold">$1,524.50</span>
            </motion.div>
          </div>
        </div>

        <p className="relative text-sm text-white/45">Sample figures for illustration.</p>
      </section>

      <section className="relative flex flex-col bg-paper">
        <div className="flex items-center gap-3 bg-ink px-6 py-4 text-white lg:hidden">
          <Mark /><span className="font-display text-xl font-bold">Accountax</span>
        </div>
        <div className="flex flex-1 items-center justify-center px-6 py-12">
          <motion.form
            onSubmit={submit}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
            className="card w-full max-w-sm p-8"
          >
            <h2 className="font-display text-3xl font-bold tracking-tight">Sign in</h2>
            <p className="mt-1 text-sm text-ink/60">Use the email and password your admin gave you.</p>

            <label className="lbl mt-7" htmlFor="email">Email</label>
            <input id="email" type="email" required autoComplete="email" className="field py-2.5" value={email} onChange={(e) => setEmail(e.target.value)} />

            <label className="lbl mt-4" htmlFor="password">Password</label>
            <div className="relative">
              <input id="password" type={show ? "text" : "password"} required autoComplete="current-password" className="field py-2.5 pr-11" value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-2 text-ink/45 transition-colors hover:bg-brand-soft hover:text-brand-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {err && <p role="alert" className="mt-4 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{err}</p>}

            <button className="btn-primary mt-6 w-full py-2.5 text-base" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Sign in
            </button>
          </motion.form>
        </div>
      </section>
    </div>
  );
}
