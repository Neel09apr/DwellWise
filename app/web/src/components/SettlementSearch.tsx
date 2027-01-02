import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { api, type SettlementSummary } from "../api/client";
import { titleCase } from "../text";
import { Failure } from "./Status";

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; results: SettlementSummary[] };

const DEBOUNCE_MS = 250;

/** Town search. ``compact`` is the header's: its label is hidden and the results open over the page. */
export function SettlementSearch({ compact = false }: { compact?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setState({ kind: "idle" });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setState({ kind: "loading" });
      api
        .searchSettlements(term, controller.signal)
        .then((results) => setState({ kind: "ready", results }))
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") return;
          setState({ kind: "error", message: error instanceof Error ? error.message : "Search failed." });
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  // The header outlives the page: put the phone's keyboard away as well as the results.
  const leave = () => {
    setQuery("");
    box.current?.querySelector("input")?.blur();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const input = box.current?.querySelector("input");
    if (event.key === "Escape") {
      setQuery("");
      input?.focus();
    } else if (event.target === input && (event.key === "ArrowDown" || event.key === "Enter")) {
      event.preventDefault();
      box.current?.querySelector("a")?.focus(); // to the first result, never straight to its page
    }
  };

  return (
    <div ref={box} className={compact ? "search search-compact" : "search"} role="search" onKeyDown={onKeyDown}>
      <label htmlFor="town" className={compact ? "sr-only" : "search-label"}>
        Find a town or village
      </label>
      <input
        id="town"
        type="search"
        autoComplete="off"
        spellCheck={false}
        placeholder={compact ? "Find a town or village" : "Castlebar, Athy, Kenmare…"}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {/* Keeping the press from moving focus keeps the header's results open until the click lands. */}
      <div className={state.kind === "idle" ? "search-results" : "search-results open"} onMouseDown={(e) => e.preventDefault()}>
      <div aria-live="polite" className="search-status">
        {state.kind === "loading" && <span className="muted">Searching…</span>}
        {state.kind === "ready" && state.results.length === 0 && (
          <span className="muted">No settlement matches “{query.trim()}”.</span>
        )}
        {state.kind === "ready" && state.results.length > 0 && (
          <span className="sr-only">{state.results.length} results</span>
        )}
      </div>
      {state.kind === "error" && <Failure message={state.message} />}
      {state.kind === "ready" && state.results.length > 0 && (
        <ul className="rows">
          {state.results.map((s) => (
            <li key={s.code}>
              <Link to={`/settlements/${encodeURIComponent(s.code)}`} className="row" onClick={leave}>
                <span>{s.name}</span>
                <span className="row-meta">{s.county ? titleCase(s.county) : ""}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      </div>
    </div>
  );
}
