/** Logger minimal yang dibutuhkan services (pino memenuhinya) — services tidak bergantung pada @recap/config. */
export interface ServiceLogger {
  info(obj: object, msg: string): void;
}
