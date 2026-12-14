import { z } from "zod";

export interface Point {
  x: number;
  y: number;
}

export type Rotation = 0 | 90 | 180 | 270;

export const TYPES_COMPOSANTS = [
  "source_dc",
  "source_ac",
  "gnd",
  "resistor",
  "capacitor",
  "inductor",
  "diode",
  "led",
  "transistor_npn",
  "transistor_pnp",
  "switch",
  "probe",
] as const;

export type TypeComposant = (typeof TYPES_COMPOSANTS)[number];

export interface PinDefinition {
  nom: string;
  dx: number;
  dy: number;
}

export interface ModeleComposant {
  type: TypeComposant;
  libelle: string;
  polarise: boolean;
  symetrique: boolean;
  broches: readonly PinDefinition[];
}

export const CATALOGUE_COMPOSANTS: Record<TypeComposant, ModeleComposant> = {
  source_dc: {
    type: "source_dc",
    libelle: "Source continue (DC)",
    polarise: true,
    symetrique: false,
    broches: [
      { nom: "+", dx: 0, dy: -1 },
      { nom: "-", dx: 0, dy: 1 },
    ],
  },
  source_ac: {
    type: "source_ac",
    libelle: "Source alternative (AC)",
    polarise: false,
    symetrique: true,
    broches: [
      { nom: "1", dx: 0, dy: -1 },
      { nom: "2", dx: 0, dy: 1 },
    ],
  },
  gnd: {
    type: "gnd",
    libelle: "Masse (GND)",
    polarise: false,
    symetrique: false,
    broches: [{ nom: "gnd", dx: 0, dy: 0 }],
  },
  resistor: {
    type: "resistor",
    libelle: "Résistance",
    polarise: false,
    symetrique: true,
    broches: [
      { nom: "1", dx: -1, dy: 0 },
      { nom: "2", dx: 1, dy: 0 },
    ],
  },
  capacitor: {
    type: "capacitor",
    libelle: "Condensateur",
    polarise: false,
    symetrique: true,
    broches: [
      { nom: "1", dx: -1, dy: 0 },
      { nom: "2", dx: 1, dy: 0 },
    ],
  },
  inductor: {
    type: "inductor",
    libelle: "Inductance",
    polarise: false,
    symetrique: true,
    broches: [
      { nom: "1", dx: -1, dy: 0 },
      { nom: "2", dx: 1, dy: 0 },
    ],
  },
  diode: {
    type: "diode",
    libelle: "Diode",
    polarise: true,
    symetrique: false,
    broches: [
      { nom: "A", dx: -1, dy: 0 },
      { nom: "K", dx: 1, dy: 0 },
    ],
  },
  led: {
    type: "led",
    libelle: "LED",
    polarise: true,
    symetrique: false,
    broches: [
      { nom: "A", dx: -1, dy: 0 },
      { nom: "K", dx: 1, dy: 0 },
    ],
  },
  transistor_npn: {
    type: "transistor_npn",
    libelle: "Transistor NPN",
    polarise: true,
    symetrique: false,
    broches: [
      { nom: "B", dx: -1, dy: 0 },
      { nom: "C", dx: 1, dy: -1 },
      { nom: "E", dx: 1, dy: 1 },
    ],
  },
  transistor_pnp: {
    type: "transistor_pnp",
    libelle: "Transistor PNP",
    polarise: true,
    symetrique: false,
    broches: [
      { nom: "B", dx: -1, dy: 0 },
      { nom: "C", dx: 1, dy: -1 },
      { nom: "E", dx: 1, dy: 1 },
    ],
  },
  switch: {
    type: "switch",
    libelle: "Interrupteur",
    polarise: false,
    symetrique: true,
    broches: [
      { nom: "1", dx: -1, dy: 0 },
      { nom: "2", dx: 1, dy: 0 },
    ],
  },
  probe: {
    type: "probe",
    libelle: "Sonde",
    polarise: false,
    symetrique: false,
    broches: [{ nom: "in", dx: 0, dy: 0 }],
  },
};

export interface Composant {
  id: string;
  type: TypeComposant;
  x: number;
  y: number;
  rotation: Rotation;
  valeur?: string;
  label?: string;
}

export interface Fil {
  id: string;
  points: Point[];
}

export interface SchemaCircuitData {
  composants: Composant[];
  fils: Fil[];
}

export type SeveriteDiagnostic = "erreur" | "avertissement" | "info";

export interface Diagnostic {
  code: string;
  severite: SeveriteDiagnostic;
  message: string;
  composantIds?: string[];
}

export interface ResultatEvaluation {
  valide: boolean;
  score: number;
  diagnostics: Diagnostic[];
}

export function obtenirModeleComposant(type: TypeComposant): ModeleComposant {
  return CATALOGUE_COMPOSANTS[type];
}

/**
 * Calcule la position absolue sur la grille d'une broche selon la rotation horaire
 * du composant (0 -> (dx, dy), 90 -> (-dy, dx), 180 -> (-dx, -dy), 270 -> (dy, -dx)).
 */
export function calculerPositionBroche(composant: Composant, broche: PinDefinition): Point {
  let rx = broche.dx;
  let ry = broche.dy;

  if (composant.rotation === 90) {
    rx = -broche.dy;
    ry = broche.dx;
  } else if (composant.rotation === 180) {
    rx = -broche.dx;
    ry = -broche.dy;
  } else if (composant.rotation === 270) {
    rx = broche.dy;
    ry = -broche.dx;
  }

  return {
    x: composant.x + rx + 0,
    y: composant.y + ry + 0,
  };
}

export function obtenirBrochesAbsolues(
  composant: Composant,
): Array<{ nom: string; position: Point }> {
  const modele = obtenirModeleComposant(composant.type);
  return modele.broches.map((broche) => ({
    nom: broche.nom,
    position: calculerPositionBroche(composant, broche),
  }));
}

export const pointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

export const typeComposantSchema = z.enum(TYPES_COMPOSANTS);

export const rotationSchema = z.union([
  z.literal(0),
  z.literal(90),
  z.literal(180),
  z.literal(270),
]);

export const composantSchema = z.object({
  id: z.string().min(1),
  type: typeComposantSchema,
  x: z.number().finite(),
  y: z.number().finite(),
  rotation: rotationSchema,
  valeur: z.string().optional(),
  label: z.string().optional(),
});

export const filSchema = z.object({
  id: z.string().min(1),
  points: z.array(pointSchema).min(2),
});

export const schemaCircuitDataSchema = z.object({
  composants: z.array(composantSchema),
  fils: z.array(filSchema),
});
