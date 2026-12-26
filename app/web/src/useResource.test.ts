import { renderHook, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";

import { useResource } from "./useResource";

it("never shows one key's data as another's, even for the render before the new load starts", async () => {
  const seen: [string, unknown][] = [];
  const { rerender } = renderHook(
    ({ key }) => {
      const r = useResource(() => Promise.resolve(key), key);
      seen.push([key, r.kind === "ready" ? r.data : r.kind]);
    },
    { initialProps: { key: "a" } },
  );
  await waitFor(() => expect(seen.at(-1)).toEqual(["a", "a"]));
  rerender({ key: "b" });
  await waitFor(() => expect(seen.at(-1)).toEqual(["b", "b"]));
  expect(seen).not.toContainEqual(["b", "a"]);
});
