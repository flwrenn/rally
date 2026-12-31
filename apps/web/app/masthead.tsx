import type { ReactNode } from "react";
import { duration } from "../lib/week-stack";
import { Star } from "./icons";

type MastheadProps = {
  /** The minutes of the week. Left out until the week is read. */
  totals?: { planned: number; logged: number } | undefined;
  /** The dates of the week and the week controls. */
  children?: ReactNode;
};

export function Masthead({ totals, children }: MastheadProps) {
  return (
    <header className="masthead">
      <div className="band">
        <div className="mountain" aria-hidden="true" />
        {/* docs/design/rally.svg */}
        <svg className="wordmark" viewBox="0 0 553 87" role="img" aria-label="Rally">
          <path d="M17.61 0H110.61C155.61 0 155.61 47 125.61 54Q126.33 54.1 127.02 54.23L17.61 61.88ZM195.61 48H216.1L156.52 52.17L182.61 0H239.61L260.92 44.87L222.42 47.56L209.61 18ZM125 86.24 138.92 58.41 198.5 54.24H205L204.81 53.8L243.31 51.11L260 86.24H218L213 74.24H169L163 86.24ZM355 43.3 395 40.5V60.24H443V86.24H355ZM261 49.87 301 47.08V60.24H351V86.24H261ZM416.61 0H463.61L484.61 28L506.61 0H552.61L528.46 26.16L446.07 31.92ZM428.46 38.16 510.85 32.4 487 58.24V86.24H447V58.24ZM0 68.12 109.41 60.47Q123 63.11 123 80.24V86.24H83V73.24Q83 67.24 74 67.24H40V86.24H0ZM278.61 0H318.61V40.83L278.61 43.63ZM372.61 0H412.61V34.26L372.61 37.06ZM57.61 21V40H92.61C108.61 40 108.61 21 92.61 21Z" />
        </svg>
        {children}
      </div>
      {totals && (
        <dl className="key">
          <div>
            <dt className="swatch-planned">Planned</dt>
            <dd>{duration(totals.planned)}</dd>
          </div>
          <div>
            <dt className="swatch-logged">Logged</dt>
            <dd>{duration(totals.logged)}</dd>
          </div>
          <div>
            <dt className="swatch-effort">Effort</dt>
            <dd className="wide">wider when harder</dd>
          </div>
          <div>
            <dt className="swatch-key">
              <Star />
              Key
            </dt>
            <dd className="unseen">session</dd>
          </div>
        </dl>
      )}
    </header>
  );
}
