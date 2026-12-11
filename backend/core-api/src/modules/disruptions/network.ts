// Read-only view of the network model that `disruptions` needs (design §4.3, OQ-3, TASK-DIS-03).
// The network module (network-consultation, David) implements it; until its migrations and
// functions exist in main, the core-api runs with `networkNotAvailable`, so every target is
// unknown (422). Recorded as review.md R-21, to be reviewed by David.
import type { Tx } from '../../infra/db.js';
import type pg from 'pg';

/** The transaction client or the pool (design §4.3: "`db` é o cliente da transação em curso ou o pool"). */
export type Db = Tx | pg.Pool;

export interface LineLabel {
  id: string;
  code: string;
}

export interface StopLabel {
  id: string;
  name: string;
}

/** A recurring schedule (`schedule_versions.schedule_id`); labels from the version in force (contract of the event). */
export interface ScheduleLabel {
  id: string;
  lineId: string;
  dayType: 'weekday' | 'saturday' | 'sunday';
  /** Europe/Lisbon `HH:MM:SS`, below 24:00:00 (DV-11). */
  departureLocalTime: string;
  dayOffset: number;
  finalDestination: string;
}

export interface Occurrence {
  scheduleId: string;
  /** `YYYY-MM-DD`. */
  serviceDate: string;
  /** UTC instant of the departure from the first stop. */
  departureAt: Date;
  /** Route of the plan applicable to this occurrence (DD-13). */
  stopIds: string[];
}

export interface NetworkReader {
  findLines(db: Db, ids: readonly string[]): Promise<LineLabel[]>;
  findStops(db: Db, ids: readonly string[]): Promise<StopLabel[]>;
  findTrips(db: Db, scheduleIds: readonly string[]): Promise<ScheduleLabel[]>;
  /** Stops of the line, in line order (FD-01 validation). */
  lineStopIds(db: Db, lineId: string): Promise<string[]>;
  /** Schedule ids of the line. */
  tripsOfLine(db: Db, lineId: string): Promise<string[]>;
  /** Candidate schedules that serve the stop in some published version or persisted plan. */
  tripsServingStop(db: Db, stopId: string): Promise<{ scheduleId: string; lineId: string }[]>;
  /** Occurrences departing in `[from, to)`, with the route applicable to each (DD-13). */
  occurrences(db: Db, scheduleIds: readonly string[], from: Date, to: Date): Promise<Occurrence[]>;
  /** One item per distinct route applicable to some service date of `[from, to)`; `to` null = no end. */
  routesInInterval(db: Db, scheduleIds: readonly string[], from: Date, to: Date | null): Promise<{ scheduleId: string; stopIds: string[] }[]>;
}

/** No network model yet (R-21): nothing exists, so every target is rejected as unknown. */
export const networkNotAvailable: NetworkReader = {
  findLines: async () => [],
  findStops: async () => [],
  findTrips: async () => [],
  lineStopIds: async () => [],
  tripsOfLine: async () => [],
  tripsServingStop: async () => [],
  occurrences: async () => [],
  routesInInterval: async () => [],
};
