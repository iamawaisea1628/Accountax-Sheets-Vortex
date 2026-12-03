"use client";
import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";

/** Full-screen view of a screenshot. Click anywhere or press Escape to close. */
export default function ImageViewer({ src, onClose, alt = "Screenshot" }: { src: string; onClose: () => void; alt?: string }) {
  useEffect(() => {
    if (!src) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [src, onClose]);
  return (
    <AnimatePresence>
      {src && (
        <motion.div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <motion.img src={src} alt={alt} initial={{ scale: 0.96 }} animate={{ scale: 1 }} className="max-h-[92vh] max-w-full rounded-lg bg-white shadow-2xl" />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Small clickable thumbnail; shows a grey box while the link loads. */
export function Thumb({ src, onOpen, label = "View screenshot", size = "h-16 w-16" }: { src?: string; onOpen: (s: string) => void; label?: string; size?: string }) {
  return (
    <button type="button" onClick={() => src && onOpen(src)} aria-label={label} className="shrink-0">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" className={`${size} rounded-md object-cover ring-1 ring-rule transition hover:ring-brand`} /> : <div className={`${size} rounded-md bg-rule`} />}
    </button>
  );
}

export const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const pill: Record<string, string> = {
  pending: "bg-gold/15 text-[#8a5f0a]", approved: "bg-brand-soft text-brand-dark", partial: "bg-[#e7f0ff] text-[#2f5fb3]",
  paid: "bg-ink text-white", rejected: "bg-danger/10 text-danger", entered: "bg-brand-soft text-brand-dark",
};
export const kindPillCls = (k: string) => (k === "deposit" ? "bg-brand-soft text-brand-dark" : "bg-danger/10 text-danger");
export const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** Tell the top bar that a pending count changed. */
export const pendingChanged = () => window.dispatchEvent(new Event("ax:pending-changed"));
