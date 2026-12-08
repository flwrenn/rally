export const load = (fixture: string) => import(`../../db/src/` + fixture + `.ts`);
