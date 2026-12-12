import { useEffect, useId, useRef, useState } from "react";
import { api } from "../services/api";
import { useDebounced } from "../hooks/useAsync";
import { canonicalPlace, localizePlace, useLanguage } from "../hooks/useLanguage";

type Item = { id: number; name: string; district?: string | null };

/** Accessible autocomplete (ARIA combobox) backed by /api/stops/suggest. */
export default function StopInput({ label, value, onChange, error, placeholder, name, required }:
  { label: string; value: string; onChange: (v: string) => void; error?: string; placeholder?: string; name?: string; required?: boolean }) {
  const id = useId();
  const { language, t } = useLanguage();
  const displayValue = localizePlace(value, language) || "";
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const typed = useRef(false);
  const q = useDebounced(value, 150);

  useEffect(() => {
    if (!typed.current) return;
    let alive = true;
    api.get("/stops/suggest", { q: canonicalPlace(q, language) }).then((r) => { if (alive) { setItems(r.items); setActive(-1); } }).catch(() => alive && setItems([]));
    return () => { alive = false; };
  }, [q, language]);

  const pick = (it: Item) => { typed.current = false; onChange(it.name); setOpen(false); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter" && open && active >= 0 && items[active]) { e.preventDefault(); pick(items[active]); }
    else if (e.key === "Escape") setOpen(false);
  };

  return (
    <div className="field">
      <label htmlFor={id}>{t(label)}</label>
      <input id={id} name={name} className="input" role="combobox" required={required} aria-required={required || undefined} aria-expanded={open && items.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} autoComplete="off" placeholder={placeholder} value={displayValue}
        onChange={(e) => { typed.current = true; onChange(canonicalPlace(e.target.value, language)); setOpen(true); }} onFocus={() => { typed.current = true; setOpen(true); api.get("/stops/suggest", { q: canonicalPlace(value, language) }).then((r) => setItems(r.items)).catch(() => {}); }}
        onBlur={() => setTimeout(() => setOpen(false), 120)} onKeyDown={onKey} />
      {open && items.length > 0 && (
        <ul className="combo-list" role="listbox" id={`${id}-list`}>
          {items.map((it, i) => (
            <li key={it.id} role="option" aria-selected={i === active} onMouseDown={(e) => { e.preventDefault(); pick(it); }}>
              <span>{localizePlace(it.name, language)}</span><small>{localizePlace(it.district, language)}</small>
            </li>
          ))}
        </ul>
      )}
      {error && <span className="field-error" id={`${id}-err`}>{error}</span>}
    </div>
  );
}
