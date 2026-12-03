"use client";
import { useEffect, useRef, useState } from "react";
import { ClipboardPaste, ImagePlus, X } from "lucide-react";

/** First image file in a paste or drop, if any. */
function imageFrom(items: DataTransferItemList | null | undefined, files: FileList | null | undefined): File | null {
  for (const it of Array.from(items ?? [])) {
    if (it.kind === "file" && it.type.startsWith("image/")) {
      const f = it.getAsFile();
      if (f) return f;
    }
  }
  return Array.from(files ?? []).find((f) => f.type.startsWith("image/")) ?? null;
}

/**
 * Screenshot box: press Ctrl+V (Cmd+V) anywhere on the page, use the Paste button,
 * drag an image in, or tap to choose a file. Only one picker should be on screen at a time,
 * because a page-wide paste goes to every mounted picker.
 */
export default function ImagePicker({ file, onChange, label = "screenshot" }: { file: File | null; onChange: (f: File | null) => void; label?: string }) {
  const [preview, setPreview] = useState("");
  const [hint, setHint] = useState("");
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const change = useRef(onChange);
  useEffect(() => { change.current = onChange; }, [onChange]);

  useEffect(() => {
    if (!file) { setPreview(""); return; }
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  // Ctrl+V anywhere on the page, unless the person is pasting text into a field.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = imageFrom(e.clipboardData?.items, e.clipboardData?.files);
      if (!f) return;
      e.preventDefault();
      setHint("");
      change.current(f);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  async function pasteButton() {
    setHint("");
    try {
      if (!navigator.clipboard?.read) throw new Error("unsupported");
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (type) {
          const blob = await item.getType(type);
          change.current(new File([blob], `pasted.${type.split("/")[1] || "png"}`, { type }));
          return;
        }
      }
      setHint(`No image found. Copy the ${label} first, then press Paste.`);
    } catch {
      setHint("This browser blocked the Paste button. Press Ctrl+V (Cmd+V on Mac) instead, or tap the box to choose a file.");
    }
  }

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const f = imageFrom(e.dataTransfer.items, e.dataTransfer.files); if (f) change.current(f); }}
        className={`relative flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center text-sm text-ink/65 transition ${over ? "border-brand bg-brand-soft/50" : "border-[#bccbc2] bg-paper hover:border-brand hover:bg-brand-soft/50"}`}
      >
        {preview ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt={`${label} preview`} className="max-h-56 rounded-md" />
            <button type="button" aria-label={`Remove ${label}`} onClick={(e) => { e.stopPropagation(); change.current(null); }} className="absolute right-2 top-2 rounded-full bg-white p-1 text-ink/60 shadow hover:text-danger"><X className="h-4 w-4" /></button>
          </>
        ) : (
          <>
            <ImagePlus className="h-7 w-7 text-brand" />
            <span><span className="font-semibold text-ink">Press Ctrl+V to paste</span> the {label}</span>
            <span className="text-xs text-ink/50">or drag it here, or tap to choose a file</span>
          </>
        )}
        <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0] ?? null; if (f) change.current(f); e.target.value = ""; }} />
      </div>
      <button type="button" onClick={pasteButton} className="btn-ghost mt-2 w-full !py-1.5 text-sm"><ClipboardPaste className="h-4 w-4" /> Paste from clipboard</button>
      {hint && <p className="mt-1 text-xs text-danger">{hint}</p>}
    </div>
  );
}
