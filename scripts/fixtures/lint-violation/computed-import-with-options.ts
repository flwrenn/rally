export const load = (name: string) => import(name, { with: { type: "json" } });
