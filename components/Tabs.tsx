"use client";
import { motion } from "framer-motion";

type Tab = { id: string; label: string; badge?: number };

export default function Tabs({ tabs, value, onChange, id }: { tabs: Tab[]; value: string; onChange: (v: string) => void; id: string }) {
  return (
    <div role="tablist" className="seg">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)} className={`seg-btn ${value === t.id ? "!text-white" : ""}`}>
          {value === t.id && <motion.span layoutId={`tab-${id}`} className="seg-on" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
          <span className="relative">
            {t.label}
            {!!t.badge && <span className="tnum ml-2 rounded-full bg-gold px-1.5 py-0.5 text-[11px] font-bold text-white">{t.badge}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}
