import { useRef } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";

import { SettlementSearch } from "./components/SettlementSearch";

/** Header, page and the attribution every page must carry (CC BY 4.0). */
export function Layout() {
  const { pathname } = useLocation();
  const menu = useRef<HTMLElement>(null);
  const isHome = pathname === "/";
  const inTowns = isHome || /^\/(counties|settlements)\//.test(pathname);
  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="header">
        <div className="wrap">
          <Link to="/" className="brand">
            <img src="/mark-small.svg" alt="" width={38} height={24} />
            <span>DwellWise</span>
          </Link>
          {/* A row on wide screens; below them a popover, so the browser closes it on Escape or a click outside. */}
          <nav
            id="menu"
            ref={menu}
            popover="auto"
            className="header-nav"
            aria-label="Main"
            onClick={() => menu.current?.hidePopover?.()}
          >
            <Link to="/" aria-current={isHome ? "page" : inTowns ? "true" : undefined}>
              Towns
            </Link>
            <NavLink to="/sites">Screen a location</NavLink>
            <NavLink to="/costs">Cost estimate</NavLink>
          </nav>
          {!isHome && <SettlementSearch compact />}
          <button type="button" className="button menu-button" popoverTarget="menu">
            Menu
          </button>
        </div>
      </header>
      <main id="main" className="main wrap">
        <Outlet />
      </main>
      <footer className="footer">
        <div className="wrap">
          <div>
            <p className="footer-name">DwellWise</p>
            <p>Every Irish town&rsquo;s public planning record, before the first planning meeting.</p>
          </div>
          <nav aria-label="Explore">
            <h2>Explore</h2>
            <ul>
              <li>
                <Link to="/">Towns</Link>
              </li>
              <li>
                <Link to="/sites">Screen a location</Link>
              </li>
              <li>
                <Link to="/costs">Cost estimate</Link>
              </li>
            </ul>
          </nav>
          <div>
            <h2>About the record</h2>
            <p>
              A non-statutory tool. Evidence describes towns, and the record around a location you mark. Never a verdict,
              a value or planning advice.
            </p>
            <p>Boundaries © Tailte Éireann, CC BY 4.0.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
