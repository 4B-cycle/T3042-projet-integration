import { describe, expect, it } from "vitest";
import { evaluerCircuit, valeursEquivalentes } from "../src/lib/circuits/evaluator.js";
import { cleBroche, extraireNetlist } from "../src/lib/circuits/netlist.js";
import type { SchemaCircuitData } from "../src/lib/circuits/types.js";

function construireFiltreRcSolution(): SchemaCircuitData {
  // Vin (1, 3): 1=(1,2), 2=(1,4)
  // R1  (4, 2): 1=(3,2), 2=(5,2)
  // C1  (6, 3): 1=(6,2), 2=(6,4)
  // GND (1, 6): gnd=(1,6)
  // Probe(8, 2): in=(8,2)
  return {
    composants: [
      { id: "V1", type: "source_ac", x: 1, y: 3, rotation: 0, valeur: "5V" },
      { id: "R1", type: "resistor", x: 4, y: 2, rotation: 0, valeur: "10k" },
      { id: "C1", type: "capacitor", x: 6, y: 3, rotation: 90, valeur: "100nF" },
      { id: "G1", type: "gnd", x: 1, y: 6, rotation: 0 },
      { id: "P1", type: "probe", x: 8, y: 2, rotation: 0 },
    ],
    fils: [
      { id: "w1", points: [{ x: 1, y: 2 }, { x: 3, y: 2 }] },
      { id: "w2", points: [{ x: 5, y: 2 }, { x: 8, y: 2 }] }, // passe par (6,2) = C1:1 (jonction en T)
      { id: "w3", points: [{ x: 1, y: 4 }, { x: 6, y: 4 }] },
      { id: "w4", points: [{ x: 1, y: 4 }, { x: 1, y: 6 }] },
    ],
  };
}

describe("moteur de circuits — extraction de netlist (Union-Find)", () => {
  it("fusionne une jonction fil-sur-fil en T dans le même nœud électrique", () => {
    const schema: SchemaCircuitData = {
      composants: [
        { id: "R1", type: "resistor", x: 2, y: 2, rotation: 0 }, // 1=(1,2), 2=(3,2)
        { id: "R2", type: "resistor", x: 7, y: 2, rotation: 0 }, // 1=(6,2), 2=(8,2)
        { id: "P1", type: "probe", x: 5, y: 5, rotation: 0 }, // in=(5,5)
      ],
      fils: [
        // Fil horizontal de (3,2) à (6,2)
        { id: "w_horiz", points: [{ x: 3, y: 2 }, { x: 6, y: 2 }] },
        // Fil vertical partant de (5,5) et venant faire un T sur w_horiz en (5,2)
        { id: "w_T", points: [{ x: 5, y: 5 }, { x: 5, y: 2 }] },
      ],
    };

    const netlist = extraireNetlist(schema);
    const nR1 = netlist.brocheVersNoeud[cleBroche("R1", "2")];
    const nR2 = netlist.brocheVersNoeud[cleBroche("R2", "1")];
    const nP1 = netlist.brocheVersNoeud[cleBroche("P1", "in")];

    expect(nR1).toBeDefined();
    expect(nR1).toBe(nR2);
    expect(nR1).toBe(nP1);
  });

  it("laisse deux fils qui se croisent en croix (+) sans point commun sur 2 nœuds distincts", () => {
    const schema: SchemaCircuitData = {
      composants: [
        { id: "R1", type: "resistor", x: 1, y: 5, rotation: 0 }, // 2=(2,5)
        { id: "R2", type: "resistor", x: 9, y: 5, rotation: 0 }, // 1=(8,5)
        { id: "R3", type: "resistor", x: 5, y: 1, rotation: 90 }, // 2=(5,2)
        { id: "R4", type: "resistor", x: 5, y: 9, rotation: 90 }, // 1=(5,8)
      ],
      fils: [
        // Fil horizontal (2,5) -> (8,5)
        { id: "w_h", points: [{ x: 2, y: 5 }, { x: 8, y: 5 }] },
        // Fil vertical (5,2) -> (5,8) : croise w_h en (5,5) sans sommet commun
        { id: "w_v", points: [{ x: 5, y: 2 }, { x: 5, y: 8 }] },
      ],
    };

    const netlist = extraireNetlist(schema);
    const nH1 = netlist.brocheVersNoeud[cleBroche("R1", "2")];
    const nH2 = netlist.brocheVersNoeud[cleBroche("R2", "1")];
    const nV1 = netlist.brocheVersNoeud[cleBroche("R3", "2")];
    const nV2 = netlist.brocheVersNoeud[cleBroche("R4", "1")];

    expect(nH1).toBe(nH2);
    expect(nV1).toBe(nV2);
    expect(nH1).not.toBe(nV1);
  });
});

describe("moteur de circuits — évaluation topologique et pédagogique", () => {
  it("valide un filtre RC déplacé et pivoté sur la grille", () => {
    const solution = construireFiltreRcSolution();
    // Même filtre RC déplacé en (20,20) et pivoté (source horizontale, R vertical, C horizontal)
    // V_etu (20, 20) rot 90 -> 1=(20,20)?? Non: (0,-1)->(1,0)=(21,20), (0,1)->(-1,0)=(19,20)
    // R_etu (21, 22) rot 90 -> 1=(21,21), 2=(21,23)
    // C_etu (23, 24) rot 0  -> 1=(22,24), 2=(24,24)
    // G_etu (19, 24) rot 0  -> gnd=(19,24)
    // P_etu (21, 25) rot 0  -> in=(21,25)
    const soumis: SchemaCircuitData = {
      composants: [
        { id: "V_etu", type: "source_ac", x: 20, y: 20, rotation: 90, valeur: "5 V" },
        { id: "R_etu", type: "resistor", x: 21, y: 22, rotation: 90, valeur: "10 kΩ" },
        { id: "C_etu", type: "capacitor", x: 23, y: 24, rotation: 0, valeur: "0,1 µF" },
        { id: "G_etu", type: "gnd", x: 19, y: 24, rotation: 0 },
        { id: "P_etu", type: "probe", x: 21, y: 25, rotation: 0 },
      ],
      fils: [
        // Nœud V1:1 - R1:1
        { id: "f1", points: [{ x: 21, y: 20 }, { x: 21, y: 21 }] },
        // Nœud R1:2 - C1:1 - P1
        {
          id: "f2",
          points: [
            { x: 21, y: 23 },
            { x: 21, y: 24 },
            { x: 22, y: 24 },
          ],
        },
        { id: "f3", points: [{ x: 21, y: 24 }, { x: 21, y: 25 }] },
        // Nœud masse: V1:2 (19,20) - G1 (19,24) - C1:2 (24,24)
        {
          id: "f4",
          points: [
            { x: 19, y: 20 },
            { x: 19, y: 24 },
          ],
        },
        {
          id: "f5",
          points: [
            { x: 19, y: 24 },
            { x: 19, y: 26 },
            { x: 24, y: 26 },
            { x: 24, y: 24 },
          ],
        },
      ],
    };

    const res = evaluerCircuit(soumis, solution);
    expect(res.valide).toBe(true);
    expect(res.score).toBe(100);
    expect(res.diagnostics.some((d) => d.code === "CIRCUIT_VALIDE")).toBe(true);
  });

  it("accepte un composant non polarisé (résistance) monté dans l'autre sens", () => {
    const solution = construireFiltreRcSolution();
    const soumis: SchemaCircuitData = {
      ...solution,
      composants: solution.composants.map((c) =>
        c.id === "R1" ? { ...c, rotation: 180 as const } : c,
      ),
    };

    const res = evaluerCircuit(soumis, solution);
    expect(res.valide).toBe(true);
    expect(res.score).toBe(100);
  });

  it("détecte une polarité inversée sur une diode (redressement mono-alternance)", () => {
    // V_ac (1,3) rot 0: 1=(1,2), 2=(1,4)
    // D1   (4,2) rot 0: A=(3,2), K=(5,2)
    // R1   (6,3) rot 90: 1=(6,2), 2=(6,4)
    // GND  (1,6)
    // P1   (7,2)
    const solution: SchemaCircuitData = {
      composants: [
        { id: "V1", type: "source_ac", x: 1, y: 3, rotation: 0 },
        { id: "D1", type: "diode", x: 4, y: 2, rotation: 0 },
        { id: "R1", type: "resistor", x: 6, y: 3, rotation: 90, valeur: "1k" },
        { id: "G1", type: "gnd", x: 1, y: 6, rotation: 0 },
        { id: "P1", type: "probe", x: 7, y: 2, rotation: 0 },
      ],
      fils: [
        { id: "w1", points: [{ x: 1, y: 2 }, { x: 3, y: 2 }] },
        { id: "w2", points: [{ x: 5, y: 2 }, { x: 7, y: 2 }] }, // passe par (6,2)
        { id: "w3", points: [{ x: 1, y: 4 }, { x: 6, y: 4 }] },
        { id: "w4", points: [{ x: 1, y: 4 }, { x: 1, y: 6 }] },
      ],
    };

    expect(evaluerCircuit(solution, solution).valide).toBe(true);

    // Diode retournée à 180° : A=(5,2), K=(3,2)
    const diodeInversee: SchemaCircuitData = {
      ...solution,
      composants: solution.composants.map((c) =>
        c.id === "D1" ? { ...c, rotation: 180 as const } : c,
      ),
    };

    const res = evaluerCircuit(diodeInversee, solution);
    expect(res.valide).toBe(false);
    expect(res.diagnostics.some((d) => d.code === "POLARITE_INVERSEE")).toBe(true);
    expect(
      res.diagnostics.find((d) => d.code === "POLARITE_INVERSEE")?.composantIds,
    ).toContain("D1");
  });

  it("détecte un court-circuit direct sur la source", () => {
    const solution = construireFiltreRcSolution();
    const courtCircuit: SchemaCircuitData = {
      ...solution,
      fils: [
        ...solution.fils,
        // Relie directement les deux bornes de V1: (1,2) et (1,4)
        { id: "w_cc", points: [{ x: 1, y: 2 }, { x: 0, y: 2 }, { x: 0, y: 4 }, { x: 1, y: 4 }] },
      ],
    };

    const res = evaluerCircuit(courtCircuit, solution);
    expect(res.valide).toBe(false);
    expect(res.score).toBe(0);
    expect(res.diagnostics.some((d) => d.code === "COURT_CIRCUIT_SOURCE")).toBe(true);
  });

  it("détecte un composant manquant, une masse manquante et une broche flottante", () => {
    const solution = construireFiltreRcSolution();
    // On retire C1 et G1, et le fil w2 laisse R1:2 en l'air (ou relié uniquement à P1 ? Non, si on retire w2, R1:2 est flottant et P1 est flottant)
    const incomplet: SchemaCircuitData = {
      composants: [
        { id: "V1", type: "source_ac", x: 1, y: 3, rotation: 0 },
        { id: "R1", type: "resistor", x: 4, y: 2, rotation: 0 },
        { id: "P1", type: "probe", x: 8, y: 2, rotation: 0 },
      ],
      fils: [{ id: "w1", points: [{ x: 1, y: 2 }, { x: 3, y: 2 }] }],
    };

    const res = evaluerCircuit(incomplet, solution);
    expect(res.valide).toBe(false);
    const codes = res.diagnostics.map((d) => d.code);
    expect(codes).toContain("MASSE_MANQUANTE");
    expect(codes).toContain("COMPOSANT_MANQUANT");
    expect(codes).toContain("BROCHE_FLOTTANTE");
  });

  it("valide une commutation par transistor NPN et détecte l'inversion des broches B et E", () => {
    // Montage :
    // V_cc (1,3) rot 0: +=(1,2), -=(1,4)
    // R_c  (4,1) rot 0: 1=(3,1), 2=(5,1)
    // R_b  (2,3) rot 0: 1=(1,3)? Non, mettons R_b en (3,3) rot 0: 1=(2,3), 2=(4,3)
    // Q1   (5,3) rot 0: B=(4,3), C=(6,2), E=(6,4)
    // G1   (1,6) rot 0: gnd=(1,6)
    const solution: SchemaCircuitData = {
      composants: [
        { id: "VCC", type: "source_dc", x: 1, y: 3, rotation: 0, valeur: "5V" },
        { id: "RC", type: "resistor", x: 4, y: 1, rotation: 0, valeur: "1k" },
        { id: "RB", type: "resistor", x: 3, y: 3, rotation: 0, valeur: "10k" },
        { id: "Q1", type: "transistor_npn", x: 5, y: 3, rotation: 0 },
        { id: "G1", type: "gnd", x: 1, y: 6, rotation: 0 },
      ],
      fils: [
        // Alimentation VCC+ -> RC:1 et RB:1
        { id: "f1", points: [{ x: 1, y: 2 }, { x: 1, y: 1 }, { x: 3, y: 1 }] },
        { id: "f2", points: [{ x: 1, y: 2 }, { x: 2, y: 2 }, { x: 2, y: 3 }] },
        // RC:2 -> Q1:C
        { id: "f3", points: [{ x: 5, y: 1 }, { x: 6, y: 1 }, { x: 6, y: 2 }] },
        // RB:2 (4,3) touche déjà Q1:B (4,3) directement
        // Masse : VCC- (1,4), G1 (1,6), Q1:E (6,4)
        { id: "f4", points: [{ x: 1, y: 4 }, { x: 1, y: 6 }] },
        { id: "f5", points: [{ x: 1, y: 4 }, { x: 6, y: 4 }] },
      ],
    };

    expect(evaluerCircuit(solution, solution).valide).toBe(true);

    // L'étudiant inverse le câblage de B et E sur Q1 :
    // RB:2 (4,3) part vers Q1:E (6,4), et la masse (1,4) part vers Q1:B (4,3)
    const beInverses: SchemaCircuitData = {
      composants: [
        { id: "VCC", type: "source_dc", x: 1, y: 3, rotation: 0, valeur: "5V" },
        { id: "RC", type: "resistor", x: 4, y: 1, rotation: 0, valeur: "1k" },
        // On décale RB à x=2, y=3? Non, mettons RB en (2,3) -> 1=(1,3), 2=(3,3) pour ne pas toucher (4,3)
        { id: "RB", type: "resistor", x: 2, y: 3, rotation: 0, valeur: "10k" },
        { id: "Q1", type: "transistor_npn", x: 5, y: 3, rotation: 0 },
        { id: "G1", type: "gnd", x: 1, y: 6, rotation: 0 },
      ],
      fils: [
        // VCC+ -> RC:1 et RB:1
        { id: "f1", points: [{ x: 1, y: 2 }, { x: 1, y: 1 }, { x: 3, y: 1 }] },
        { id: "f2", points: [{ x: 1, y: 2 }, { x: 1, y: 3 }] },
        // RC:2 -> Q1:C
        { id: "f3", points: [{ x: 5, y: 1 }, { x: 6, y: 1 }, { x: 6, y: 2 }] },
        // RB:2 (3,3) -> Q1:E (6,4) en passant par y=5 pour ne pas toucher Q1:B (4,3)
        {
          id: "f4",
          points: [
            { x: 3, y: 3 },
            { x: 3, y: 5 },
            { x: 6, y: 5 },
            { x: 6, y: 4 },
          ],
        },
        // Masse VCC- (1,4) -> G1 (1,6) et -> Q1:B (4,3)
        { id: "f5", points: [{ x: 1, y: 4 }, { x: 1, y: 6 }] },
        {
          id: "f6",
          points: [
            { x: 1, y: 4 },
            { x: 4, y: 4 },
            { x: 4, y: 3 },
          ],
        },
      ],
    };

    const res = evaluerCircuit(beInverses, solution);
    expect(res.valide).toBe(false);
    const diag = res.diagnostics.find((d) => d.code === "BROCHES_INVERSEES");
    expect(diag).toBeDefined();
    expect(diag?.message).toContain("B et E");
  });

  it("normalise les valeurs électriques et signale une valeur incorrecte", () => {
    expect(valeursEquivalentes("10k", "10 kΩ")).toBe(true);
    expect(valeursEquivalentes("10k", "10000")).toBe(true);
    expect(valeursEquivalentes("100nF", "0.1uF")).toBe(true);
    expect(valeursEquivalentes("100nF", "0,1 µF")).toBe(true);
    expect(valeursEquivalentes("4k7", "4.7 kΩ")).toBe(true);
    expect(valeursEquivalentes("10k", "22k")).toBe(false);

    const solution = construireFiltreRcSolution();
    const mauvaiseValeur: SchemaCircuitData = {
      ...solution,
      composants: solution.composants.map((c) =>
        c.id === "R1" ? { ...c, valeur: "47k" } : c,
      ),
    };

    const res = evaluerCircuit(mauvaiseValeur, solution);
    expect(res.valide).toBe(true);
    expect(res.score).toBe(85);
    expect(res.diagnostics.some((d) => d.code === "VALEUR_INCORRECTE")).toBe(true);
  });
});
