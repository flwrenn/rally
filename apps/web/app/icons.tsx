import type { SPORTS } from "@rally/engine";

const lines = {
  previous: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  more: "M12 4v16M4 12h16",
  less: "M4 12h16",
  close: "M5 5l14 14M19 5L5 19",
  logged: "M3 12l6 6 12-13",
};

export function Icon({ name }: { name: keyof typeof lines }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={lines[name]} />
    </svg>
  );
}

/** The drawings in docs/design/icons. */
const drawings: Record<(typeof SPORTS)[number], string> = {
  "trail-running":
    "M0.5 21.5 9.2 3 14 9.8 16.6 6.8 23.5 21.5H12.82L16.42 17.76L9.03 13.66L12.32 10.3L10.88 8.9L5.77 14.14L13.18 18.24L10.04 21.5Z",
  gym: "M1.21 7.5L3.41 7.5 2.79 16.5 0.59 16.5ZM5.26 4L9.26 4 8.14 20 4.14 20ZM10.4 10.6L13.8 10.6 13.6 13.4 10.2 13.4ZM15.86 4L19.86 4 18.74 20 14.74 20ZM21.21 7.5L23.41 7.5 22.79 16.5 20.59 16.5Z",
  bouldering:
    "M1.6 3.8 8 1 13 4.6 11.2 10 4 11.2ZM2.4 15.4 8.8 12.8 13 18 8.6 23 2.8 21.4ZM14.6 9.4 20.8 7 23.4 11.4 20.8 17.2 14.8 16.4Z",
  other:
    "M8.4 5H10.98L10.79 14.77L16.1 17.86L17.1 16.14L12.81 13.63L12.98 5H15.8L21.6 10.2L21.2 17.6L15.4 22.8H8L2.4 17.6L2.8 10.2ZM8.6 0.8H15.8L15.6 3.4H8.4Z",
};

type SportIconProps = { sport: keyof typeof drawings; isKey?: boolean };

/** The sport of a session, with a star pinned to it when the session is Key. */
export function SportIcon({ sport, isKey = false }: SportIconProps) {
  return (
    <span className="sport-icon">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={drawings[sport]} />
      </svg>
      {isKey && <Star />}
    </span>
  );
}

/** The mark of a Key session. */
export function Star() {
  return (
    <svg className="star" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 1.3 15 8.77 23.03 9.32 16.85 14.48 18.82 22.28 12 18 5.18 22.28 7.15 14.48 0.97 9.32 9 8.77Z" />
    </svg>
  );
}
