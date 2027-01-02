import { useEffect } from "react";

/** The browser tab's title for a page; the site's name alone until the page knows its own. */
export function usePageTitle(title: string | null) {
  useEffect(() => {
    document.title = title ? `${title} | DwellWise` : "DwellWise";
  }, [title]);
}
