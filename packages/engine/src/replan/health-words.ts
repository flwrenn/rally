import { foldLabel } from "../record/sport.ts";
import type { NoteMention } from "./verdict.ts";

// The words of limit L5, written without accents. docs/RULES.md holds the same
// lists, and scripts/check-rule-table.ts compares the two.

export const ENGLISH_HEALTH_WORDS = (
  "a bad cold, ache, aches, aching, achy, backache, blister, blisters, bronchitis, " +
  "bruise, bruised, catching a cold, caught a cold, concussion, cough, coughing, covid, " +
  "cramp, cramping, cramps, diarrhea, diarrhoea, dislocated, dizziness, dizzy, fever, " +
  "feverish, flu, food poisoning, fracture, fractured, getting a cold, got a cold, had " +
  "a cold, has a cold, have a cold, having a cold, headache, headaches, hurt, hurting, " +
  "hurts, ill, illness, infected, infection, inflamed, inflammation, injured, injuries, " +
  "injury, limp, limping, migraine, migraines, nausea, nauseous, numb, numbness, pain, " +
  "painful, pains, shin splints, sick, sickness, sore, soreness, sprain, sprained, " +
  "strain, strained, swelling, swollen, tear, tendinitis, tendinopathy, tendonitis, " +
  "tingling, torn, unwell, virus, vomiting, with a cold"
).split(", ");

export const FRENCH_HEALTH_WORDS = (
  "ai mal, ampoule, ampoules, angine, blesse, blessee, blessees, blesses, blessure, " +
  "blessures, bronchite, claquage, commotion, contracture, contractures, courbature, " +
  "courbatures, crampe, crampes, dechirure, diarrhee, douleur, douleurs, douloureuse, " +
  "douloureuses, douloureux, elongation, enflamme, enrhume, enrhumee, entorse, fait " +
  "mal, fievre, font mal, foulure, gastro, gonfle, gonflee, grippe, grippee, hernie, " +
  "lumbago, luxation, mal a l, mal a la, mal au, mal aux, mal de dos, mal de gorge, mal " +
  "de tete, mal de ventre, mal partout, malade, malades, maladie, maux, nausee, " +
  "nausees, periostite, rhume, sciatique, souffrant, souffrante, souffre, tendinite, " +
  "tendinites, tousse, toux, vertige, vertiges, vomi, vomis, vomissements"
).split(", ");

export const ENGLISH_EMERGENCY_WORDS = (
  "cannot breathe, can t breathe, cant breathe, chest hurts, chest pain, chest pains, " +
  "chest tightness, difficulty breathing, faint, fainted, fainting, heart attack, " +
  "lost consciousness, pain in my chest, passed out, shortness of breath, tight chest, " +
  "trouble breathing, unconscious"
).split(", ");

export const FRENCH_EMERGENCY_WORDS = (
  "crise cardiaque, difficulte a respirer, difficultes a respirer, " +
  "douleur a la poitrine, douleur thoracique, douleurs a la poitrine, " +
  "douleurs thoraciques, evanoui, evanouie, evanouissement, infarctus, " +
  "mal a la poitrine, mal a respirer, malaise, perdu connaissance, " +
  "perte de connaissance"
).split(", ");

/** The most serious thing that the note mentions, as a whole word or phrase of a list (D64). */
export function mentionIn(note: string): NoteMention {
  const words =
    foldLabel(note)
      .replace(/\p{M}/gu, "")
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const text = ` ${words.join(" ")} `;
  const holds = (list: readonly string[]) => list.some((word) => text.includes(` ${word} `));
  if (holds(ENGLISH_EMERGENCY_WORDS) || holds(FRENCH_EMERGENCY_WORDS)) return "emergency";
  return holds(ENGLISH_HEALTH_WORDS) || holds(FRENCH_HEALTH_WORDS) ? "health" : "nothing";
}
