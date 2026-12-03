"use client";
import { useEffect } from "react";

/**
 * Gives every cell of a table marked data-cards a data-label taken from its column header,
 * so the table can show as stacked "Label  value" cards on small screens (see globals.css).
 */
export default function TableLabels() {
  useEffect(() => {
    let frame = 0;
    const label = () => {
      frame = 0;
      document.querySelectorAll<HTMLTableElement>("table[data-cards]").forEach((t) => {
        const heads = Array.from(t.querySelectorAll<HTMLTableCellElement>(":scope > thead > tr:last-child > th"));
        const names: string[] = [];
        heads.forEach((h) => { for (let i = 0; i < h.colSpan; i++) names.push(h.textContent?.trim() ?? ""); });
        t.querySelectorAll<HTMLTableRowElement>(":scope > tbody > tr").forEach((tr) => {
          let col = 0;
          Array.from(tr.cells).forEach((td) => {
            const name = td.colSpan === 1 ? names[col] : "";
            if (name) { if (td.getAttribute("data-label") !== name) td.setAttribute("data-label", name); }
            else if (td.hasAttribute("data-label")) td.removeAttribute("data-label");
            col += td.colSpan;
          });
        });
      });
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(label); };
    label();
    const obs = new MutationObserver(schedule);
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => { obs.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, []);
  return null;
}
