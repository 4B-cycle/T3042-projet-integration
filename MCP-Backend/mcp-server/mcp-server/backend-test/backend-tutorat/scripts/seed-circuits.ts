import type { Prisma } from "@prisma/client";
import { config } from "../src/config.js";
import { prisma } from "../src/db.js";
import { evaluerCircuit } from "../src/lib/circuits/evaluator.js";
import type { SchemaCircuitData, TypeComposant } from "../src/lib/circuits/types.js";
import { assurerMatiere } from "../src/lib/matieres.js";
import { DUREE_LIEN_ATELIER_SECONDES, creerJetonAtelier } from "../src/routes/circuits.js";

interface DefinitionExerciceCircuit {
  titreAffiche: string;
  typeCircuit: string;
  remplaceTypes?: string[];
  niveau: number;
  enonce: string;
  composantsAutorises: TypeComposant[];
  schemaInitial: SchemaCircuitData;
  schemaSolution: SchemaCircuitData;
}

const EXERCICES_CIRCUITS: DefinitionExerciceCircuit[] = [
  {
    titreAffiche: "Pont diviseur de tension",
    typeCircuit: "pont_diviseur",
    remplaceTypes: ["commutation_transistor"],
    niveau: 1,
    enonce:
      "Réalise un pont diviseur de tension avec deux résistances de 10 kΩ alimentées par la source DC, puis place la borne Vout au point milieu.",
    composantsAutorises: ["source_dc", "resistor", "gnd", "probe"],
    schemaInitial: {
      composants: [
        { id: "V1", type: "source_dc", x: 2, y: 4, rotation: 0, valeur: "5V", label: "Vcc" },
        { id: "G1", type: "gnd", x: 2, y: 8, rotation: 0, label: "GND" },
      ],
      fils: [],
    },
    schemaSolution: {
      composants: [
        { id: "V1", type: "source_dc", x: 2, y: 4, rotation: 0, valeur: "5V", label: "Vcc" },
        { id: "R1", type: "resistor", x: 6, y: 3, rotation: 90, valeur: "10k", label: "R1" },
        { id: "R2", type: "resistor", x: 6, y: 6, rotation: 90, valeur: "10k", label: "R2" },
        { id: "P1", type: "probe", x: 9, y: 4, rotation: 0, label: "Vout" },
        { id: "G1", type: "gnd", x: 2, y: 8, rotation: 0, label: "GND" },
      ],
      fils: [
        { id: "w1", points: [{ x: 2, y: 3 }, { x: 2, y: 2 }, { x: 6, y: 2 }] },
        { id: "w2", points: [{ x: 6, y: 4 }, { x: 6, y: 5 }] },
        { id: "w3", points: [{ x: 6, y: 4 }, { x: 9, y: 4 }] },
        { id: "w4", points: [{ x: 2, y: 5 }, { x: 2, y: 8 }] },
        { id: "w5", points: [{ x: 2, y: 7 }, { x: 6, y: 7 }] },
      ],
    },
  },
  {
    titreAffiche: "Filtre passe-bas RC",
    typeCircuit: "filtre_rc",
    niveau: 1,
    enonce:
      "Réalise un filtre passe-bas avec une résistance de 10 kΩ et un condensateur de 100 nF, puis place la borne Vout en sortie.",
    composantsAutorises: ["source_ac", "resistor", "capacitor", "gnd", "probe"],
    schemaInitial: {
      composants: [
        { id: "V1", type: "source_ac", x: 2, y: 4, rotation: 0, valeur: "5V", label: "Vac" },
        { id: "G1", type: "gnd", x: 2, y: 7, rotation: 0, label: "GND" },
      ],
      fils: [],
    },
    schemaSolution: {
      composants: [
        { id: "V1", type: "source_ac", x: 2, y: 4, rotation: 0, valeur: "5V", label: "Vac" },
        { id: "R1", type: "resistor", x: 5, y: 3, rotation: 0, valeur: "10k", label: "R1" },
        { id: "C1", type: "capacitor", x: 8, y: 4, rotation: 90, valeur: "100nF", label: "C1" },
        { id: "P1", type: "probe", x: 10, y: 3, rotation: 0, label: "Vout" },
        { id: "G1", type: "gnd", x: 2, y: 7, rotation: 0, label: "GND" },
      ],
      fils: [
        { id: "w1", points: [{ x: 2, y: 3 }, { x: 4, y: 3 }] },
        { id: "w2", points: [{ x: 6, y: 3 }, { x: 10, y: 3 }] },
        { id: "w3", points: [{ x: 2, y: 5 }, { x: 8, y: 5 }] },
        { id: "w4", points: [{ x: 2, y: 5 }, { x: 2, y: 7 }] },
      ],
    },
  },
  {
    titreAffiche: "Redressement simple",
    typeCircuit: "redressement",
    niveau: 1,
    enonce:
      "Réalise un montage redresseur simple avec une diode et une résistance de 1 kΩ, puis place la borne Vout en sortie.",
    composantsAutorises: ["source_ac", "diode", "resistor", "gnd", "probe"],
    schemaInitial: {
      composants: [
        { id: "V1", type: "source_ac", x: 2, y: 4, rotation: 0, valeur: "12V", label: "Vac" },
        { id: "G1", type: "gnd", x: 2, y: 7, rotation: 0, label: "GND" },
      ],
      fils: [],
    },
    schemaSolution: {
      composants: [
        { id: "V1", type: "source_ac", x: 2, y: 4, rotation: 0, valeur: "12V", label: "Vac" },
        { id: "D1", type: "diode", x: 5, y: 3, rotation: 0, valeur: "1N4148", label: "D1" },
        { id: "R1", type: "resistor", x: 8, y: 4, rotation: 90, valeur: "1k", label: "R1" },
        { id: "P1", type: "probe", x: 10, y: 3, rotation: 0, label: "Vout" },
        { id: "G1", type: "gnd", x: 2, y: 7, rotation: 0, label: "GND" },
      ],
      fils: [
        { id: "w1", points: [{ x: 2, y: 3 }, { x: 4, y: 3 }] },
        { id: "w2", points: [{ x: 6, y: 3 }, { x: 10, y: 3 }] },
        { id: "w3", points: [{ x: 2, y: 5 }, { x: 8, y: 5 }] },
        { id: "w4", points: [{ x: 2, y: 5 }, { x: 2, y: 7 }] },
      ],
    },
  },
];

async function main() {
  // 1. Auto-vérification de chaque solution avant toute écriture en base
  for (const def of EXERCICES_CIRCUITS) {
    const check = evaluerCircuit(def.schemaSolution, def.schemaSolution);
    if (!check.valide || check.score !== 100) {
      throw new Error(
        `Auto-vérification échouée pour « ${def.titreAffiche} » (score=${check.score}) : ${JSON.stringify(check.diagnostics)}`,
      );
    }
  }

  // 2. Résolution non destructive de la matière
  const matiere = await assurerMatiere("Électronique");
  const baseUrl = (config.DASHBOARD_URL_PUBLIQUE ?? `http://localhost:${config.PORT}`).replace(
    /\/+$/,
    "",
  );

  console.log(`Matière : ${matiere.nom} (id=${matiere.id}, cle=${matiere.cle})`);
  console.log(`Validité des liens générés : ${DUREE_LIEN_ATELIER_SECONDES} secondes\n`);

  // 3. Upsert idempotent des 3 exercices et de leur SchemaCircuit (sans doublon si l'énoncé change)
  for (const def of EXERCICES_CIRCUITS) {
    const typesRecherche = [def.typeCircuit, ...(def.remplaceTypes ?? [])];
    const schemaExistant = await prisma.schemaCircuit.findFirst({
      where: {
        typeCircuit: { in: typesRecherche },
        exercice: { matiereId: matiere.id, documentId: null },
      },
      include: { exercice: true },
    });

    let exercice = schemaExistant?.exercice ?? null;
    if (exercice) {
      exercice = await prisma.exercice.update({
        where: { id: exercice.id },
        data: { enonce: def.enonce, niveau: def.niveau },
      });
    } else {
      exercice = await prisma.exercice.findFirst({
        where: {
          enonce: def.enonce,
          matiereId: matiere.id,
          documentId: null,
        },
      });
      if (!exercice) {
        exercice = await prisma.exercice.create({
          data: {
            niveau: def.niveau,
            enonce: def.enonce,
            matiereId: matiere.id,
          },
        });
      }
    }

    const schemaInitialJson = def.schemaInitial as unknown as Prisma.InputJsonValue;
    const schemaSolutionJson = def.schemaSolution as unknown as Prisma.InputJsonValue;
    const autorisesJson = def.composantsAutorises as unknown as Prisma.InputJsonValue;

    await prisma.schemaCircuit.upsert({
      where: { exerciceId: exercice.id },
      create: {
        exerciceId: exercice.id,
        typeCircuit: def.typeCircuit,
        schemaInitial: schemaInitialJson,
        schemaSolution: schemaSolutionJson,
        composantsAutorises: autorisesJson,
      },
      update: {
        typeCircuit: def.typeCircuit,
        schemaInitial: schemaInitialJson,
        schemaSolution: schemaSolutionJson,
        composantsAutorises: autorisesJson,
      },
    });

    const tokenEtudiant = creerJetonAtelier(
      { mode: "etudiant", etudiantId: "alice", exerciceId: exercice.id },
      config.OPENWEBUI_JWT_SECRET,
      DUREE_LIEN_ATELIER_SECONDES,
    );
    const tokenProf = creerJetonAtelier(
      { mode: "prof", exerciceId: exercice.id },
      config.OPENWEBUI_JWT_SECRET,
      DUREE_LIEN_ATELIER_SECONDES,
    );

    console.log(`[Exercice #${exercice.id}] ${def.titreAffiche} (${def.typeCircuit}) — Auto-vérification OK (100/100)`);
    console.log(`  Mode Étudiant (alice) : ${baseUrl}/ui/circuit.html?token=${tokenEtudiant}`);
    console.log(`  Mode Professeur       : ${baseUrl}/ui/circuit.html?token=${tokenProf}\n`);
  }
}

main()
  .catch((erreur) => {
    console.error(erreur);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
