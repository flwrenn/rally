export const text = async () => `loaded ${Object.keys(await import("@rally/db")).length}`;
