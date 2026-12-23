/** Characters to try where a pattern takes many. */
const CHARACTERS = [..."aesx1é9ZI -_.,'’·/:;!?()[]<>#@&*~\n\t\"0|+=\\", "ß", "字", "🙂", "\u0301"];

type Random = { upTo: (count: number) => number; pick: <T>(list: readonly T[]) => T };

function randomFrom(seed: number): Random {
  let state = (Math.imul(seed + 1, 2_654_435_761) ^ 0x9e3779b9) >>> 0;
  const upTo = (count: number) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return Math.floor((state / 2 ** 32) * count);
  };
  return { upTo, pick: (list) => list[upTo(list.length)] as never };
}

/** One text that a regular expression is likely to match. It need not, because the tests judge any text. */
export function sampleOf(pattern: string, seed: number, fillers: readonly string[]): string {
  const random = randomFrom(seed);
  const groups: string[] = [];
  let at = 0;

  const known = new Map<string, RegExp | undefined>();
  /** Whether one part of the pattern, such as a class, takes a character. */
  const takes = (atom: string, character: string): boolean => {
    if (!known.has(atom)) {
      try {
        known.set(atom, new RegExp(`^(?:${atom})$`, "iu"));
      } catch {
        known.set(atom, undefined);
      }
    }
    return known.get(atom)?.test(character) ?? false;
  };
  const character = (atom: string): string => {
    if (/^[^\\.[]$/u.test(atom) && random.upTo(5) > 0) return atom;
    const options = [...CHARACTERS, ...atom].filter((each) => takes(atom, each));
    return options.length === 0 ? "" : random.pick(options);
  };

  const alternatives = (): string => {
    const options = [sequence()];
    while (pattern[at] === "|") {
      at += 1;
      options.push(sequence());
    }
    return random.pick(options);
  };

  const sequence = (): string => {
    let text = "";
    while (at < pattern.length && pattern[at] !== "|" && pattern[at] !== ")") text += term();
    return text;
  };

  /** How often the part before this place comes, and a move past that sign. */
  const times = (): [number, number] | undefined => {
    const rest = pattern.slice(at);
    const [sign, least, comma, most] = /^(?:[*+?]|\{(\d+)(,?)(\d*)\})\??/u.exec(rest) ?? [];
    if (sign === undefined) return undefined;
    at += sign.length;
    if (sign.startsWith("*")) return [0, 4];
    if (sign.startsWith("+")) return [1, 5];
    if (sign.startsWith("?")) return [0, 1];
    const from = Number(least);
    return [from, comma === "" ? from : most === "" ? from + 3 : Number(most)];
  };

  const term = (): string => {
    const start = at;
    const sign = pattern[at];
    if (sign === "(") {
      const [opening = "("] = /^\((?:\?(?:<[=!]|[=!:]|<\w+>))?/u.exec(pattern.slice(at)) ?? [];
      at += opening.length;
      const inside = at;
      const first = alternatives();
      const end = at;
      at += 1;
      if (/[!]$/u.test(opening)) return "";
      if (opening === "(" || /<\w+>$/u.test(opening)) groups.push(first);
      const many = times();
      if (many === undefined) return first;
      const after = at;
      let text = "";
      for (
        let left = many[0] + random.upTo(Math.min(4, many[1] - many[0]) + 1);
        left > 0;
        left -= 1
      ) {
        at = inside;
        text += alternatives();
      }
      at = Math.max(after, end);
      return text;
    }
    if (sign === "^" || sign === "$") {
      at += 1;
      return "";
    }
    let atom = sign ?? "";
    if (sign === "[") {
      const [whole = "["] = /^\[(?:[^\]\\]|\\.)*\]/u.exec(pattern.slice(at)) ?? [];
      atom = whole;
    } else if (sign === "\\") {
      const [whole = "\\"] =
        /^\\(?:[pP]\{[^}]*\}|u\{[^}]*\}|u[\da-f]{4}|x[\da-f]{2}|k<\w+>|[\s\S])/iu.exec(
          pattern.slice(at),
        ) ?? [];
      atom = whole;
    }
    at = start + Math.max(1, atom.length);
    if (/^\\[bB]$/u.test(atom)) return "";
    const back = /^\\([1-9])$/u.exec(atom)?.[1];
    const many = times() ?? [1, 1];
    const count = many[0] + random.upTo(Math.min(6, many[1] - many[0]) + 1);
    if (back !== undefined) return (groups[Number(back) - 1] ?? "").repeat(Math.max(1, count));
    // A part that takes any number of characters can hold a whole phrase.
    if (many[1] > 1 && random.upTo(3) > 0) {
      const filler = random.pick(fillers);
      if ([...filler].every((each) => takes(atom, each))) return filler;
    }
    const one = character(atom);
    if (random.upTo(2) === 0) return one.repeat(count);
    return Array.from({ length: count }, () => character(atom)).join("");
  };

  let text = "";
  while (at < pattern.length) {
    text += alternatives();
    // A bracket with no partner would stop the reading.
    if (pattern[at] === ")") at += 1;
  }
  return text;
}
