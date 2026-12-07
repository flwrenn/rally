export const load = (name: string) => import(`../../db/src/${name}.ts`);
