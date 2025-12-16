export interface Person {
  id_hint: string; // "unknown" or "enrolled:<name>"
  bbox: [number, number, number, number]; // [x, y, width, height]
  action: string;
  appearance?: {
    hair_color?: string;
    hair_style?: string;
    clothing_color?: string;
    clothing_type?: string;
    approximate_age?: string;
    other_notable_features?: string;
  };
  confidence: number;
}

export interface ContextAtom {
  ts: string;
  scene: string;
  people: Person[];
  objects: unknown[];
  text: unknown[];
  hazards: unknown[];
  anomalies: unknown[];
}

const MAX_ATOMS = 300; // ~5 minutes at 1 fps

const stm: ContextAtom[] = [];

export function addAtom(atom: ContextAtom) {
  stm.push(atom);
  if (stm.length > MAX_ATOMS) {
    stm.shift();
  }
}

export function getRecentAtoms(limit = 60): ContextAtom[] {
  return stm.slice(-limit);
}


