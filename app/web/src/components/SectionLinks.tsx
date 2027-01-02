import { useEffect, useRef, useState } from "react";

type Place = { id: string; top: number; left: number };

/** The id of the section being read: the last in the left column to start above ``line``, or the one just jumped to. */
export function currentSection(places: Place[], line: number, hash: string, atEnd: boolean) {
  // Sections sit side by side, and the last ones can never reach the line: then the link that was followed wins.
  const jumped = places.find((t) => t.id === hash);
  if (jumped && (Math.abs(jumped.top - line) <= 40 || (atEnd && jumped.top > line))) return jumped.id;
  const column = Math.min(...places.map((t) => t.left));
  const tops = places.filter((t) => t.left === column);
  let current = tops[0];
  for (const t of tops) if (t.top <= line && (!current || current.top > line || t.top > current.top)) current = t;
  return current?.id ?? null;
}

/** The page's sections as a row of links that stays on screen, with the one being read marked. */
export function SectionLinks({ links }: { links: { id: string; label: string }[] }) {
  const list = useRef<HTMLOListElement>(null);
  const ids = links.map((l) => l.id).join(" ");
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const root = document.documentElement;
      // scroll-padding-top is where a followed link stops: below whatever is stuck to the top of the screen.
      const line = (parseFloat(getComputedStyle(root).scrollPaddingTop) || 0) + 16;
      const places = ids.split(" ").flatMap((id) => {
        const target = document.getElementById(id);
        if (!target) return [];
        // A target is a section or the heading inside one: the column is the section's, or padding would count as one.
        const column = (target.closest("section") ?? target).getBoundingClientRect();
        return [{ id, top: target.getBoundingClientRect().top, left: Math.round(column.left) }];
      });
      const atEnd = window.scrollY + window.innerHeight >= root.scrollHeight - 2;
      setCurrent(currentSection(places, line, decodeURIComponent(window.location.hash.slice(1)), atEnd));
    };
    const schedule = () => {
      frame ||= window.requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("hashchange", schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("hashchange", schedule);
    };
  }, [ids]);

  // On a phone the row scrolls sideways: keep the marked link in it, without moving the page.
  useEffect(() => {
    const ol = list.current;
    const link = ol?.querySelector<HTMLElement>("[aria-current]");
    if (ol && link) ol.scrollLeft = link.offsetLeft - (ol.clientWidth - link.offsetWidth) / 2;
  }, [current]);

  return (
    <nav className="section-links" aria-label="On this page">
      <ol ref={list}>
        {links.map((l) => (
          <li key={l.id}>
            <a href={`#${l.id}`} aria-current={l.id === current ? "true" : undefined}>
              {l.label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
