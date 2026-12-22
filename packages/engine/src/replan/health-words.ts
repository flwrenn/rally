import { foldLabel } from "../record/sport.ts";

// The words of limit L5, written without accents. docs/RULES.md holds the same
// list, and scripts/check-rule-table.ts compares the two.

export const ENGLISH_HEALTH_WORDS = (
  "ache, aches, aching, achy, backache, blister, blisters, bronchitis, bruise, bruised, " +
  "a cold, concussion, cough, coughing, covid, cramp, cramping, cramps, diarrhea, " +
  "diarrhoea, dislocated, dizziness, dizzy, fever, feverish, flu, food poisoning, " +
  "fracture, fractured, headache, headaches, hurt, hurting, hurts, ill, illness, " +
  "infected, infection, inflamed, inflammation, injured, injuries, injury, limp, " +
  "limping, migraine, migraines, nausea, nauseous, numb, numbness, pain, painful, pains, " +
  "shin splints, sick, sickness, sore, soreness, sprain, sprained, strain, strained, " +
  "swelling, swollen, tear, tendinitis, tendinopathy, tendonitis, tingling, torn, " +
  "unwell, virus, vomiting"
).split(", ");

export const FRENCH_HEALTH_WORDS = (
  "ampoule, ampoules, angine, blesse, blessee, blessees, blesses, blessure, blessures, " +
  "bronchite, claquage, commotion, contracture, contractures, courbature, courbatures, " +
  "crampe, crampes, dechirure, diarrhee, douleur, douleurs, douloureuse, douloureuses, " +
  "douloureux, elongation, enflamme, enrhume, enrhumee, entorse, fievre, foulure, " +
  "gastro, gonfle, gonflee, grippe, grippee, hernie, lumbago, luxation, mal, malade, " +
  "malades, maladie, maux, nausee, nausees, periostite, rhume, sciatique, souffrant, " +
  "souffrante, souffre, tendinite, tendinites, tousse, toux, vertige, vertiges, vomi, " +
  "vomis, vomissements"
).split(", ");

/** Whether the note holds one of the words, as a whole word or phrase (D64). */
export function mentionsHealth(note: string): boolean {
  const words = foldLabel(note).match(/[\p{L}\p{N}]+/gu) ?? [];
  const text = ` ${words.join(" ")} `;
  return [...ENGLISH_HEALTH_WORDS, ...FRENCH_HEALTH_WORDS].some((word) =>
    text.includes(` ${word} `),
  );
}
