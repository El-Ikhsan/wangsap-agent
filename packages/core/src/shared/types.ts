export type Uuid = string;

export type Role = 'recruiter' | 'admin' | 'supervisor';

/** Siapa yang sedang meminta data — dipakai untuk scoping otorisasi. */
export interface Viewer {
  recruiterId: Uuid;
  role: Role;
}

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };
