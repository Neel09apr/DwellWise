import type { ReactNode } from "react";

import type { Figure } from "../overviewText";

type Props = {
  title: string;
  place: ReactNode;
  actions?: ReactNode; // what to do next: one primary button, one secondary
  figures?: Figure[];
  foot?: string;
};

/** The top of every page: where you are, what you can do next, and up to four facts that link to their evidence. */
export function Summary({ title, place, actions, figures = [], foot }: Props) {
  return (
    <header className="summary">
      <div className="summary-head">
        <div>
          <h1>{title}</h1>
          <p className="place">{place}</p>
        </div>
        {actions && <div className="actions">{actions}</div>}
      </div>
      {figures.length > 0 && (
        <ul className="fact-band" aria-label="Key facts">
          {figures.map((f) => (
            <li key={f.label}>
              <a href={`#${f.id}`}>
                <strong>{f.value}</strong> <span>{f.label}</span>
              </a>
              <span className="fact-detail">{f.detail}</span>
            </li>
          ))}
        </ul>
      )}
      {foot && <p className="note">{foot}</p>}
    </header>
  );
}
