// THROWAWAY: a draft of the record's types, only so the T5 trial has something to return.
export type Sport =
  | { kind: "trail-running" }
  | { kind: "gym" }
  | { kind: "bouldering" }
  | { kind: "other"; name: string };
export type Tier = "key" | "supporting" | "optional";
export type Plan = {
  id: string;
  userId: string;
  origin: { kind: "entered" } | { kind: "extracted"; confirmedAt: string };
};
export type UnconfirmedPlan = { id: string; userId: string; confirmation: "unconfirmed" };
export type PlannedSession = {
  id: string;
  planId: string;
  date: string;
  sport: Sport;
  sessionType: string;
  tier: Tier;
  minutes: number;
};
export type LoggedSession = {
  id: string;
  userId: string;
  date: string;
  sport: Sport;
  sessionType: string;
  minutes: number;
  effort: number;
  ratings: {
    breathing: number | null;
    legs: number | null;
    upperBody: number | null;
    fingers: number | null;
  };
  plannedSessionId: string | null;
  loggedAt: string;
};
export type NewPlannedSession = Omit<PlannedSession, "id">;
export type NewLoggedSession = Omit<LoggedSession, "id" | "loggedAt">;

// The one repository shape every trial variant implements.
export type RecordRepository = {
  createEnteredPlan(userId: string): Promise<Plan>;
  createExtractedPlan(userId: string): Promise<UnconfirmedPlan>;
  confirmPlan(userId: string, planId: string, at: string): Promise<Plan>;
  addPlannedSession(session: NewPlannedSession): Promise<PlannedSession>;
  logSession(session: NewLoggedSession): Promise<LoggedSession>;
  week(
    userId: string,
    from: string,
    to: string,
  ): Promise<{ planned: PlannedSession[]; logged: LoggedSession[] }>;
};
