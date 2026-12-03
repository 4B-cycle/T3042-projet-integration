import { describe, expect, it } from "vitest";
import { calculerTableau, statutDe, type CoursLigne, type ExerciceLigne, type ResultatLigne } from "../src/lib/chapitres.js";

const jour = (j: number, h = 10) => new Date(Date.UTC(2026, 10, j, h, 0));
const res = (exerciceId: number, reussi: boolean, creeLe: Date, score: number | null = null): ResultatLigne => ({
  exerciceId,
  reussi,
  score,
  creeLe,
});

const COURS: CoursLigne[] = [
  { id: 1, titre: "Le modèle OSI", matiere: "réseau" },
  { id: 2, titre: "Adressage IPv4", matiere: "réseau" },
  { id: 3, titre: "Introduction à SQL", matiere: "base de données" },
];
// OSI : 3 exercices (niveaux 1, 1, 2) ; IPv4 : 2 (niveaux 1, 3) ; SQL : aucun exercice.
const EXERCICES: ExerciceLigne[] = [
  { id: 10, niveau: 1, matiere: "réseau", coursId: 1 },
  { id: 11, niveau: 1, matiere: "réseau", coursId: 1 },
  { id: 12, niveau: 2, matiere: "réseau", coursId: 1 },
  { id: 20, niveau: 1, matiere: "réseau", coursId: 2 },
  { id: 21, niveau: 3, matiere: "réseau", coursId: 2 },
];

const chapitre = (t: ReturnType<typeof calculerTableau>, titre: string) =>
  t.matieres.flatMap((m) => m.chapitres).find((c) => c.titre === titre)!;

describe("calculerTableau : pourcentage de maîtrise par chapitre", () => {
  it("un étudiant sans aucun résultat est à 0 % partout et 'pas commencé'", () => {
    const t = calculerTableau(COURS, EXERCICES, []);
    expect(chapitre(t, "Le modèle OSI").maitrise).toBe(0);
    expect(chapitre(t, "Le modèle OSI").statut).toBe("pas_commence");
    expect(t.maitrise_globale).toBe(0);
    expect(t.exercices_tentes).toBe(0);
    expect(t.chapitres_acquis).toBe(0);
  });

  it("un chapitre sans exercice n'a pas de pourcentage (null) et ne compte pas dans le total", () => {
    const t = calculerTableau(COURS, EXERCICES, []);
    const sql = chapitre(t, "Introduction à SQL");
    expect(sql.maitrise).toBeNull();
    expect(sql.statut).toBe("sans_exercice");
    expect(t.chapitres_total).toBe(2);
  });

  it("tout réussi = 100 % et 'acquis'", () => {
    const resultats = EXERCICES.filter((e) => e.coursId === 1).map((e) => res(e.id, true, jour(1)));
    const t = calculerTableau(COURS, EXERCICES, resultats);
    expect(chapitre(t, "Le modèle OSI").maitrise).toBe(100);
    expect(chapitre(t, "Le modèle OSI").statut).toBe("acquis");
    expect(t.chapitres_acquis).toBe(1);
  });

  it("le niveau pèse : réussir le niveau 2 (poids 2) sur 1+1+2 donne 50 %", () => {
    const t = calculerTableau(COURS, EXERCICES, [res(12, true, jour(1))]);
    expect(chapitre(t, "Le modèle OSI").maitrise).toBe(50);
  });

  it("un exercice pas encore fait compte pour 0 : réussir 1 niveau-1 sur 1+1+2 donne 25 %", () => {
    const t = calculerTableau(COURS, EXERCICES, [res(10, true, jour(1))]);
    const osi = chapitre(t, "Le modèle OSI");
    expect(osi.maitrise).toBe(25);
    expect(osi.statut).toBe("a_travailler");
    expect(osi.exercices_tentes).toBe(1);
    expect(osi.exercices_reussis).toBe(1);
  });

  it("seul le DERNIER résultat d'un exercice compte (on peut progresser)", () => {
    const rate_puis_reussi = [res(10, false, jour(1)), res(10, true, jour(2))];
    const reussi_puis_rate = [res(10, true, jour(1)), res(10, false, jour(2))];
    expect(chapitre(calculerTableau(COURS, EXERCICES, rate_puis_reussi), "Le modèle OSI").maitrise).toBe(25);
    expect(chapitre(calculerTableau(COURS, EXERCICES, reussi_puis_rate), "Le modèle OSI").maitrise).toBe(0);
  });

  it("l'ordre des lignes reçues n'a pas d'importance : on trie par date", () => {
    const desordre = [res(10, true, jour(2)), res(10, false, jour(1))];
    const osi = chapitre(calculerTableau(COURS, EXERCICES, desordre), "Le modèle OSI");
    expect(osi.maitrise).toBe(25);
    expect(osi.tentatives).toBe(2);
  });

  it("un score éventuel remplace le réussi/raté : 60 sur un niveau 1 de 1+1+2 donne 15 %", () => {
    const t = calculerTableau(COURS, EXERCICES, [res(10, false, jour(1), 60)]);
    expect(chapitre(t, "Le modèle OSI").maitrise).toBe(15);
  });

  it("les statuts suivent les seuils 40 % et 70 %", () => {
    expect(statutDe(70, 3, 4)).toBe("acquis");
    expect(statutDe(69, 3, 4)).toBe("en_progres");
    expect(statutDe(40, 3, 4)).toBe("en_progres");
    expect(statutDe(39, 3, 4)).toBe("a_travailler");
    expect(statutDe(0, 0, 4)).toBe("pas_commence");
    expect(statutDe(null, 0, 0)).toBe("sans_exercice");
  });

  it("détaille chaque exercice en case (réussi / à retravailler / pas fait) et par niveau", () => {
    const t = calculerTableau(COURS, EXERCICES, [res(10, true, jour(1)), res(11, false, jour(1))]);
    const osi = chapitre(t, "Le modèle OSI");
    expect(osi.cases.map((c) => c.etat)).toEqual(["reussi", "a_retravailler", "pas_fait"]);
    expect(osi.par_niveau).toEqual([
      { niveau: 1, total: 2, reussis: 1 },
      { niveau: 2, total: 1, reussis: 0 },
    ]);
    expect(osi.derniere_activite).toBe(jour(1).toISOString());
  });

  it("la maîtrise d'une matière et la globale pondèrent tous les exercices (pas la moyenne des chapitres)", () => {
    // OSI : poids 4, tout réussi ; IPv4 : poids 4, rien fait -> 50 % pour la matière "réseau"
    const resultats = EXERCICES.filter((e) => e.coursId === 1).map((e) => res(e.id, true, jour(1)));
    const t = calculerTableau(COURS, EXERCICES, resultats);
    expect(t.matieres.find((m) => m.matiere === "réseau")!.maitrise).toBe(50);
    expect(t.maitrise_globale).toBe(50);
  });

  it("regroupe les exercices sans chapitre par matière, sans tenir compte de la casse", () => {
    const orphelins: ExerciceLigne[] = [
      { id: 30, niveau: 1, matiere: "Réseau", coursId: null },
      { id: 31, niveau: 1, matiere: "réseau ", coursId: null },
    ];
    const t = calculerTableau(COURS, [...EXERCICES, ...orphelins], [res(30, true, jour(1))]);
    const reseau = t.matieres.find((m) => m.matiere === "réseau")!;
    const generaux = reseau.chapitres.filter((c) => c.cours_id === null);
    expect(generaux).toHaveLength(1);
    expect(generaux[0]!.titre).toBe("Exercices généraux");
    expect(generaux[0]!.exercices_total).toBe(2);
    expect(generaux[0]!.maitrise).toBe(50);
    expect(reseau.chapitres[reseau.chapitres.length - 1]!.cours_id).toBeNull(); // en dernier
  });

  it("ignore les résultats d'exercices inconnus et garde des totaux cohérents", () => {
    const t = calculerTableau(COURS, EXERCICES, [res(999, true, jour(1))]);
    expect(t.tentatives).toBe(0);
    expect(t.maitrise_globale).toBe(0);
  });

  it("sans cours ni exercice : tableau vide, sans pourcentage", () => {
    const t = calculerTableau([], [], []);
    expect(t.maitrise_globale).toBeNull();
    expect(t.matieres).toEqual([]);
    expect(t.chapitres_total).toBe(0);
  });

  it("trie les matières par ordre alphabétique français", () => {
    const t = calculerTableau(COURS, [...EXERCICES, { id: 40, niveau: 1, matiere: "base de données", coursId: 3 }], []);
    expect(t.matieres.map((m) => m.matiere)).toEqual(["base de données", "réseau"]);
  });
});
