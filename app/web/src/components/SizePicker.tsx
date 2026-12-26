import { useSearchParams } from "react-router-dom";

import { asSize, SIZES, type Size } from "./planningText";

/** The scheme size in the URL (?size=), so a page can be shared or printed with it. */
export function useSize(): [Size | null, (next: Size | null) => void] {
  const [params, setParams] = useSearchParams();
  const choose = (next: Size | null) =>
    setParams(
      (prev) => {
        const out = new URLSearchParams(prev);
        if (next) out.set("size", next);
        else out.delete("size");
        return out;
      },
      { replace: true, preventScrollReset: true },
    );
  return [asSize(params.get("size")), choose];
}

/** One button per size; the chosen one is a black plate (a mark, never a colour) and is announced as pressed. */
export function SizePicker({ size, onChoose }: { size: Size | null; onChoose: (s: Size | null) => void }) {
  const options = [{ value: null, label: "All residential" }, ...SIZES];
  return (
    <div className="size-picker" role="group" aria-label="Scheme size">
      {options.map((o) => (
        <button key={o.label} type="button" aria-pressed={size === o.value} onClick={() => onChoose(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
