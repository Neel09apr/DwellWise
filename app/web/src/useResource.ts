import { useEffect, useState } from "react";

export type Resource<T> = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; data: T };

/** Load once per key, cancel on change or unmount. One shape for every page. */
export function useResource<T>(load: (signal: AbortSignal) => Promise<T>, key: string): Resource<T> {
  const [state, setState] = useState<{ key: string; resource: Resource<T> }>({ key, resource: { kind: "loading" } });

  // `load` is a new closure every render; `key` is what identifies the resource.
  useEffect(() => {
    const controller = new AbortController();
    setState({ key, resource: { kind: "loading" } });
    load(controller.signal)
      .then((data) => setState({ key, resource: { kind: "ready", data } }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        const message = error instanceof Error ? error.message : "Something went wrong.";
        setState({ key, resource: { kind: "error", message } });
      });
    return () => controller.abort();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Until the effect above runs, the state still holds the previous key's data: never show it as this key's.
  return state.key === key ? state.resource : { kind: "loading" };
}
