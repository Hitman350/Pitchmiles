import { Suspense } from 'react';
import { NavLink, Outlet } from 'react-router';
import { CricketBall } from './ui.tsx';
import { WakeGate } from './WakeGate.tsx';

export function Layout() {
  return (
    <>
      <header className="header">
        <div className="header-inner">
          <NavLink to="/" className="brand">
            <img src="/favicon.svg" alt="" /> PitchMiles
          </NavLink>
          <nav className="nav" aria-label="Main">
            <NavLink to="/" end>
              Overview
            </NavLink>
            <NavLink to="/team">Team</NavLink>
            <NavLink to="/optimise">Optimise</NavLink>
            <NavLink to="/findings">Findings</NavLink>
          </nav>
        </div>
      </header>
      <main className="main">
        <WakeGate>
          <Suspense
            fallback={
              <p className="muted loading">
                <CricketBall className="spin" /> Loading…
              </p>
            }
          >
            <Outlet />
          </Suspense>
        </WakeGate>
      </main>
      <footer className="footer">
        Match data: Cricsheet (IPL 2022 to 2026). Travel is inferred from fixtures; emission factors and rail
        times are approximate and cited in the README. Not an official IPL schedule.
      </footer>
    </>
  );
}
