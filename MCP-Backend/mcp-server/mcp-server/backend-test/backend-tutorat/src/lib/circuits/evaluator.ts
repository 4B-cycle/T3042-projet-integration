import { type Netlist, cleBroche, extraireNetlist } from "./netlist.js";
import {
  type Composant,
  type Diagnostic,
  type ResultatEvaluation,
  type SchemaCircuitData,
  TYPES_COMPOSANTS,
  type TypeComposant,
  obtenirModeleComposant,
} from "./types.js";

const MULTIPLICATEURS_SI: Record<string, number> = {
  G: 1e9,
  Meg: 1e6,
  M: 1e6,
  k: 1e3,
  K: 1e3,
  R: 1,
  "Ω": 1,
  ohm: 1,
  m: 1e-3,
  u: 1e-6,
  "µ": 1e-6,
  μ: 1e-6,
  n: 1e-9,
  p: 1e-12,
};

export type ValeurNormalisee =
  | { kind: "numeric"; value: number }
  | { kind: "text"; value: string };

const RKM_REGEX =
  /^([0-9]+)\s*(G|Meg|M|k|K|R|Ω|ohm|m|u|µ|μ|n|p)\s*([0-9]+)\s*(?:Ω|ohms?|F|H|V|A|Hz|W)?$/;
const VALEUR_NUM_REGEX =
  /^([+-]?[0-9]+(?:[.,][0-9]+)?(?:[eE][+-]?[0-9]+)?)\s*(G|Meg|M|k|K|m|u|µ|μ|n|p)?\s*(?:Ω|ohms?|F|H|V|A|Hz|W)?$/;

export function normaliserValeur(valeur: string): ValeurNormalisee {
  const propre = valeur.trim();

  const matchRkm = RKM_REGEX.exec(propre);
  if (matchRkm) {
    const entier = matchRkm[1]!;
    const prefixe = matchRkm[2]!;
    const frac = matchRkm[3]!;
    const mult = MULTIPLICATEURS_SI[prefixe] ?? 1;
    const num = Number(`${entier}.${frac}`) * mult;
    if (Number.isFinite(num)) {
      return { kind: "numeric", value: num };
    }
  }

  const matchNum = VALEUR_NUM_REGEX.exec(propre);
  if (matchNum) {
    const nombreBrut = matchNum[1]!.replace(",", ".");
    const prefixe = matchNum[2];
    const mult = prefixe ? (MULTIPLICATEURS_SI[prefixe] ?? 1) : 1;
    const num = Number(nombreBrut) * mult;
    if (Number.isFinite(num)) {
      return { kind: "numeric", value: num };
    }
  }

  return {
    kind: "text",
    value: propre.toUpperCase().replace(/\s+/g, ""),
  };
}

export function valeursEquivalentes(v1: string, v2: string): boolean {
  const n1 = normaliserValeur(v1);
  const n2 = normaliserValeur(v2);

  if (n1.kind === "numeric" && n2.kind === "numeric") {
    const echelle = Math.max(1, Math.abs(n1.value), Math.abs(n2.value));
    return Math.abs(n1.value - n2.value) <= 1e-6 * echelle;
  }
  if (n1.kind === "text" && n2.kind === "text") {
    return n1.value === n2.value;
  }
  return false;
}

type ModeComparaison = "strict" | "polarite_relaxee";

interface PinMappingOption {
  mapping: Record<string, string>;
  inverse: boolean;
}

const PERMUTATIONS_BCE: readonly (readonly [string, string, string])[] = [
  ["B", "C", "E"],
  ["B", "E", "C"],
  ["C", "B", "E"],
  ["C", "E", "B"],
  ["E", "B", "C"],
  ["E", "C", "B"],
];

function obtenirOptionsBroches(
  type: TypeComposant,
  mode: ModeComparaison,
): PinMappingOption[] {
  const modele = obtenirModeleComposant(type);
  const broches = modele.broches;

  if (broches.length === 1) {
    const p0 = broches[0]!.nom;
    return [{ mapping: { [p0]: p0 }, inverse: false }];
  }

  if (broches.length === 2) {
    const p0 = broches[0]!.nom;
    const p1 = broches[1]!.nom;
    const identite: PinMappingOption = {
      mapping: { [p0]: p0, [p1]: p1 },
      inverse: false,
    };

    if (modele.symetrique) {
      return [
        identite,
        { mapping: { [p0]: p1, [p1]: p0 }, inverse: false },
      ];
    }

    if (mode === "polarite_relaxee") {
      return [
        identite,
        { mapping: { [p0]: p1, [p1]: p0 }, inverse: true },
      ];
    }

    return [identite];
  }

  if (type === "transistor_npn" || type === "transistor_pnp") {
    if (mode === "strict") {
      return [{ mapping: { B: "B", C: "C", E: "E" }, inverse: false }];
    }
    return PERMUTATIONS_BCE.map(([b, c, e]) => ({
      mapping: { B: b, C: c, E: e },
      inverse: !(b === "B" && c === "C" && e === "E"),
    }));
  }

  const identite: Record<string, string> = {};
  for (const b of broches) {
    identite[b.nom] = b.nom;
  }
  return [{ mapping: identite, inverse: false }];
}

function construireSignaturesNoeuds(
  netlist: Netlist,
  mode: ModeComparaison,
): Map<string, string> {
  const signatures = new Map<string, string>();
  for (const noeud of netlist.noeuds) {
    const etiquettes = noeud.connexions.map((conn) => {
      if (mode === "strict") {
        const modele = obtenirModeleComposant(conn.typeComposant);
        const brocheNorm = modele.symetrique ? "*" : conn.broche;
        return `${conn.typeComposant}:${brocheNorm}`;
      }
      return conn.typeComposant;
    });
    etiquettes.sort();
    signatures.set(noeud.id, `${noeud.connexions.length}|${etiquettes.join(",")}`);
  }
  return signatures;
}

function signaturesEquivalentes(
  sigSub: Map<string, string>,
  sigSol: Map<string, string>,
): boolean {
  if (sigSub.size !== sigSol.size) return false;
  const a = Array.from(sigSub.values()).sort();
  const b = Array.from(sigSol.values()).sort();
  return a.every((val, idx) => val === b[idx]);
}

interface CorrespondanceComposant {
  soumis: Composant;
  solution: Composant;
  pinMapping: Record<string, string>;
  inverse: boolean;
}

interface ResultatIsomorphisme {
  correspondances: CorrespondanceComposant[];
  nbInversions: number;
  nbEcartsValeur: number;
}

function compterEcartsValeur(sub: Composant, sol: Composant): number {
  if (!sol.valeur || sol.valeur.trim() === "") return 0;
  if (!sub.valeur || sub.valeur.trim() === "") return 1;
  return valeursEquivalentes(sub.valeur, sol.valeur) ? 0 : 1;
}

function chercherIsomorphisme(
  soumis: SchemaCircuitData,
  solution: SchemaCircuitData,
  netlistSub: Netlist,
  netlistSol: Netlist,
  mode: ModeComparaison,
): ResultatIsomorphisme | null {
  if (soumis.composants.length !== solution.composants.length) return null;
  if (netlistSub.noeuds.length !== netlistSol.noeuds.length) return null;

  const sigSub = construireSignaturesNoeuds(netlistSub, mode);
  const sigSol = construireSignaturesNoeuds(netlistSol, mode);
  if (!signaturesEquivalentes(sigSub, sigSol)) return null;

  const solParType = new Map<TypeComposant, Composant[]>();
  for (const comp of solution.composants) {
    const liste = solParType.get(comp.type);
    if (liste) {
      liste.push(comp);
    } else {
      solParType.set(comp.type, [comp]);
    }
  }

  // Vérifier que les effectifs par type coïncident
  const subParType = new Map<TypeComposant, number>();
  for (const comp of soumis.composants) {
    subParType.set(comp.type, (subParType.get(comp.type) ?? 0) + 1);
  }
  for (const [type, count] of subParType) {
    if ((solParType.get(type)?.length ?? 0) !== count) {
      return null;
    }
  }

  // Pré-filtrer les candidats par type et signature des nœuds incidents
  const candidatsParComp = new Map<string, Composant[]>();
  for (const subComp of soumis.composants) {
    const candidatsType = solParType.get(subComp.type) ?? [];
    const options = obtenirOptionsBroches(subComp.type, mode);
    const candidatsCompatibles = candidatsType.filter((solComp) =>
      options.some((opt) => {
        for (const [subPin, solPin] of Object.entries(opt.mapping)) {
          const nSub = netlistSub.brocheVersNoeud[cleBroche(subComp.id, subPin)];
          const nSol = netlistSol.brocheVersNoeud[cleBroche(solComp.id, solPin)];
          if (!nSub || !nSol) return false;
          if (sigSub.get(nSub) !== sigSol.get(nSol)) return false;
        }
        return true;
      }),
    );
    if (candidatsCompatibles.length === 0) return null;
    candidatsParComp.set(subComp.id, candidatsCompatibles);
  }

  // Heuristique MRV : placer d'abord les composants les plus contraints
  const ordreSub = [...soumis.composants].sort((a, b) => {
    const lenA = candidatsParComp.get(a.id)?.length ?? 0;
    const lenB = candidatsParComp.get(b.id)?.length ?? 0;
    if (lenA !== lenB) return lenA - lenB;
    return a.id.localeCompare(b.id);
  });

  const usedSolIds = new Set<string>();
  const subToSolNode = new Map<string, string>();
  const solToSubNode = new Map<string, string>();
  const pile: CorrespondanceComposant[] = [];

  let meilleur: ResultatIsomorphisme | null = null;
  let solutionsTrouvees = 0;
  const MAX_SOLUTIONS = 64;

  function estMeilleur(
    nbInv: number,
    nbVal: number,
    actuel: ResultatIsomorphisme | null,
  ): boolean {
    if (!actuel) return true;
    if (nbInv !== actuel.nbInversions) return nbInv < actuel.nbInversions;
    return nbVal < actuel.nbEcartsValeur;
  }

  function backtrack(index: number, nbInv: number, nbVal: number): void {
    if (solutionsTrouvees >= MAX_SOLUTIONS) return;
    if (
      meilleur &&
      (nbInv > meilleur.nbInversions ||
        (nbInv === meilleur.nbInversions && nbVal >= meilleur.nbEcartsValeur))
    ) {
      return;
    }

    if (index === ordreSub.length) {
      solutionsTrouvees++;
      if (estMeilleur(nbInv, nbVal, meilleur)) {
        meilleur = {
          correspondances: [...pile],
          nbInversions: nbInv,
          nbEcartsValeur: nbVal,
        };
      }
      return;
    }

    const subComp = ordreSub[index]!;
    const candidats = candidatsParComp.get(subComp.id) ?? [];
    const options = obtenirOptionsBroches(subComp.type, mode);

    for (const solComp of candidats) {
      if (usedSolIds.has(solComp.id)) continue;

      const deltaVal = compterEcartsValeur(subComp, solComp);

      for (const opt of options) {
        const deltaInv = opt.inverse ? 1 : 0;
        const nouveauxNoeuds: Array<[string, string]> = [];
        let compatible = true;

        for (const [subPin, solPin] of Object.entries(opt.mapping)) {
          const nSub = netlistSub.brocheVersNoeud[cleBroche(subComp.id, subPin)];
          const nSol = netlistSol.brocheVersNoeud[cleBroche(solComp.id, solPin)];
          if (!nSub || !nSol) {
            compatible = false;
            break;
          }
          if (sigSub.get(nSub) !== sigSol.get(nSol)) {
            compatible = false;
            break;
          }

          const dejaSol = subToSolNode.get(nSub);
          const dejaSub = solToSubNode.get(nSol);

          // Vérifier aussi les affectations en cours dans nouveauxNoeuds
          let conflitLocal = false;
          for (const [pSub, pSol] of nouveauxNoeuds) {
            if (pSub === nSub && pSol !== nSol) conflitLocal = true;
            if (pSol === nSol && pSub !== nSub) conflitLocal = true;
          }
          if (conflitLocal) {
            compatible = false;
            break;
          }

          if (dejaSol !== undefined && dejaSol !== nSol) {
            compatible = false;
            break;
          }
          if (dejaSub !== undefined && dejaSub !== nSub) {
            compatible = false;
            break;
          }

          if (dejaSol === undefined) {
            nouveauxNoeuds.push([nSub, nSol]);
          }
        }

        if (!compatible) continue;

        usedSolIds.add(solComp.id);
        for (const [nSub, nSol] of nouveauxNoeuds) {
          subToSolNode.set(nSub, nSol);
          solToSubNode.set(nSol, nSub);
        }
        pile.push({
          soumis: subComp,
          solution: solComp,
          pinMapping: opt.mapping,
          inverse: opt.inverse,
        });

        backtrack(index + 1, nbInv + deltaInv, nbVal + deltaVal);

        pile.pop();
        for (const [nSub, nSol] of nouveauxNoeuds) {
          subToSolNode.delete(nSub);
          solToSubNode.delete(nSol);
        }
        usedSolIds.delete(solComp.id);

        if (solutionsTrouvees >= MAX_SOLUTIONS) return;
      }
    }
  }

  backtrack(0, 0, 0);
  return meilleur;
}

function composantCourtCircuite(comp: Composant, netlist: Netlist): boolean {
  const modele = obtenirModeleComposant(comp.type);
  if (modele.broches.length < 2) return false;
  const noeuds = new Set<string>();
  for (const b of modele.broches) {
    const n = netlist.brocheVersNoeud[cleBroche(comp.id, b.nom)];
    if (n) noeuds.add(n);
  }
  return noeuds.size < modele.broches.length;
}

function decrirePermutationTransistor(pinMapping: Record<string, string>): string {
  const paires: string[] = [];
  const vues = new Set<string>();
  for (const [subPin, solPin] of Object.entries(pinMapping)) {
    if (subPin === solPin || vues.has(subPin)) continue;
    if (pinMapping[solPin] === subPin) {
      paires.push(`${subPin} et ${solPin}`);
      vues.add(subPin);
      vues.add(solPin);
    }
  }
  if (paires.length > 0) {
    return `Broches ${paires.join(", ")} inversées`;
  }
  const details = Object.entries(pinMapping)
    .filter(([s, d]) => s !== d)
    .map(([s, d]) => `${s}→${d}`);
  return `Broches mal orientées (${details.join(", ")})`;
}

export function evaluerCircuit(
  soumis: SchemaCircuitData,
  solution: SchemaCircuitData,
): ResultatEvaluation {
  const diagnostics: Diagnostic[] = [];
  const netlistSub = extraireNetlist(soumis);
  const netlistSol = extraireNetlist(solution);

  // 1. Vérification de la masse (GND)
  const solPossedeGnd = solution.composants.some((c) => c.type === "gnd");
  const subGnds = soumis.composants.filter((c) => c.type === "gnd");
  let masseNonConnectee = false;

  if (solPossedeGnd && subGnds.length === 0) {
    diagnostics.push({
      code: "MASSE_MANQUANTE",
      severite: "erreur",
      message: "La référence de masse (GND) est manquante dans votre schéma.",
    });
  } else if (subGnds.length > 0) {
    const flottantsIds = new Set(
      netlistSub.brochesFlottantes.map((b) => b.composantId),
    );
    const tousGndFlottants = subGnds.every((g) => flottantsIds.has(g.id));
    if (tousGndFlottants) {
      masseNonConnectee = true;
      diagnostics.push({
        code: "MASSE_NON_CONNECTEE",
        severite: "erreur",
        message: "La masse (GND) n'est reliée à aucun composant du circuit.",
        composantIds: subGnds.map((g) => g.id),
      });
    }
  }

  // 2. Composants manquants ou en trop (par type)
  let effectifsIdentiques = true;
  for (const type of TYPES_COMPOSANTS) {
    const subComps = soumis.composants.filter((c) => c.type === type);
    const solComps = solution.composants.filter((c) => c.type === type);
    const modele = obtenirModeleComposant(type);

    if (subComps.length < solComps.length) {
      effectifsIdentiques = false;
      if (!(type === "gnd" && subComps.length === 0)) {
        const manquant = solComps.length - subComps.length;
        diagnostics.push({
          code: "COMPOSANT_MANQUANT",
          severite: "erreur",
          message:
            manquant === 1
              ? `Il manque un composant de type ${modele.libelle}.`
              : `Il manque ${manquant} composants de type ${modele.libelle}.`,
        });
      }
    } else if (subComps.length > solComps.length) {
      effectifsIdentiques = false;
      const surplus = subComps.length - solComps.length;
      diagnostics.push({
        code: "COMPOSANT_EN_TROP",
        severite: "erreur",
        message:
          surplus === 1
            ? `Un composant de type ${modele.libelle} est en trop.`
            : `${surplus} composants de type ${modele.libelle} sont en trop.`,
        composantIds: subComps.map((c) => c.id),
      });
    }
  }

  // 3. Broches flottantes
  const flottantesParComp = new Map<string, { type: TypeComposant; broches: string[] }>();
  for (const bf of netlistSub.brochesFlottantes) {
    if (bf.typeComposant === "gnd" && masseNonConnectee) continue;
    const entry = flottantesParComp.get(bf.composantId);
    if (entry) {
      entry.broches.push(bf.broche);
    } else {
      flottantesParComp.set(bf.composantId, {
        type: bf.typeComposant,
        broches: [bf.broche],
      });
    }
  }
  for (const [compId, info] of flottantesParComp) {
    const modele = obtenirModeleComposant(info.type);
    diagnostics.push({
      code: "BROCHE_FLOTTANTE",
      severite: "erreur",
      message: `${modele.libelle} (${compId}) : broche(s) non connectée(s) (${info.broches.join(", ")}).`,
      composantIds: [compId],
    });
  }

  // 4. Court-circuit sur source ou composant
  let courtCircuitSource = false;
  const typesCourtCircuitSol = new Set<TypeComposant>(
    solution.composants
      .filter((c) => composantCourtCircuite(c, netlistSol))
      .map((c) => c.type),
  );

  for (const comp of soumis.composants) {
    if (!composantCourtCircuite(comp, netlistSub)) continue;

    if (comp.type === "source_dc" || comp.type === "source_ac") {
      courtCircuitSource = true;
      const modele = obtenirModeleComposant(comp.type);
      diagnostics.push({
        code: "COURT_CIRCUIT_SOURCE",
        severite: "erreur",
        message: `Court-circuit direct détecté sur ${modele.libelle} (${comp.id}) : les deux bornes sont reliées au même nœud.`,
        composantIds: [comp.id],
      });
    } else if (!typesCourtCircuitSol.has(comp.type)) {
      const modele = obtenirModeleComposant(comp.type);
      diagnostics.push({
        code: "COURT_CIRCUIT_COMPOSANT",
        severite: "erreur",
        message: `Court-circuit sur ${modele.libelle} (${comp.id}) : plusieurs broches sont reliées au même nœud.`,
        composantIds: [comp.id],
      });
    }
  }

  // 5. Isomorphisme de graphe (topologie)
  let nbInversions = 0;
  let matchStrict: ResultatIsomorphisme | null = null;

  if (effectifsIdentiques && !courtCircuitSource && flottantesParComp.size === 0 && !masseNonConnectee) {
    matchStrict = chercherIsomorphisme(
      soumis,
      solution,
      netlistSub,
      netlistSol,
      "strict",
    );

    if (!matchStrict) {
      const matchRelaxe = chercherIsomorphisme(
        soumis,
        solution,
        netlistSub,
        netlistSol,
        "polarite_relaxee",
      );

      if (matchRelaxe) {
        for (const corr of matchRelaxe.correspondances) {
          if (!corr.inverse) continue;
          nbInversions++;
          const modele = obtenirModeleComposant(corr.soumis.type);

          if (
            corr.soumis.type === "transistor_npn" ||
            corr.soumis.type === "transistor_pnp"
          ) {
            diagnostics.push({
              code: "BROCHES_INVERSEES",
              severite: "erreur",
              message: `${modele.libelle} (${corr.soumis.id}) : ${decrirePermutationTransistor(corr.pinMapping)}.`,
              composantIds: [corr.soumis.id],
            });
          } else {
            diagnostics.push({
              code: "POLARITE_INVERSEE",
              severite: "erreur",
              message: `Polarité inversée sur ${modele.libelle} (${corr.soumis.id}).`,
              composantIds: [corr.soumis.id],
            });
          }
        }
      } else {
        diagnostics.push({
          code: "TOPOLOGIE_INCORRECTE",
          severite: "erreur",
          message:
            "Le câblage du circuit ne correspond pas au schéma attendu (connexions incorrectes).",
        });
      }
    }
  }

  // 6. Vérification des valeurs (si topologie stricte valide)
  if (matchStrict) {
    for (const corr of matchStrict.correspondances) {
      const valAttendue = corr.solution.valeur?.trim();
      if (!valAttendue) continue;

      const valSoumise = corr.soumis.valeur?.trim();
      const modele = obtenirModeleComposant(corr.soumis.type);

      if (!valSoumise) {
        diagnostics.push({
          code: "VALEUR_MANQUANTE",
          severite: "avertissement",
          message: `Valeur manquante pour ${modele.libelle} (${corr.soumis.id}) : attendu ${valAttendue}.`,
          composantIds: [corr.soumis.id],
        });
      } else if (!valeursEquivalentes(valSoumise, valAttendue)) {
        diagnostics.push({
          code: "VALEUR_INCORRECTE",
          severite: "avertissement",
          message: `Valeur incorrecte pour ${modele.libelle} (${corr.soumis.id}) : reçu « ${valSoumise} », attendu « ${valAttendue} ».`,
          composantIds: [corr.soumis.id],
        });
      }
    }
  }

  const erreurs = diagnostics.filter((d) => d.severite === "erreur");
  const avertissements = diagnostics.filter((d) => d.severite === "avertissement");
  const valide = erreurs.length === 0;

  let score: number;
  if (valide) {
    score = Math.max(50, 100 - 15 * avertissements.length);
    if (avertissements.length === 0) {
      diagnostics.push({
        code: "CIRCUIT_VALIDE",
        severite: "info",
        message: "Schéma valide : la topologie et les connexions sont correctes.",
      });
    }
  } else if (courtCircuitSource) {
    score = 0;
  } else if (nbInversions > 0 && erreurs.length === nbInversions) {
    score = Math.max(0, 70 - 15 * nbInversions);
  } else {
    score = Math.max(0, 60 - 15 * erreurs.length);
  }

  return {
    valide,
    score,
    diagnostics,
  };
}
