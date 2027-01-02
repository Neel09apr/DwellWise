import { Link } from "react-router-dom";

import { Breadcrumbs } from "../components/Breadcrumbs";
import { usePageTitle } from "../usePageTitle";

export function NotFoundPage() {
  usePageTitle("Page not found");
  return (
    <>
      <Breadcrumbs trail={[{ label: "Ireland", to: "/" }, { label: "Not found" }]} />
      <header className="summary">
        <h1>There is no page here.</h1>
        <p>
          <Link to="/">Find a town</Link> or browse by county.
        </p>
      </header>
    </>
  );
}
