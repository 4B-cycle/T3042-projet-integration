// Calcul de la progression de l'étudiant, chapitre par chapitre (fonction pure : aucune base ici).
//
// Un chapitre = un cours (table "cours"). Les exercices lui sont rattachés par exercice.coursId.
// Les exercices sans chapitre sont regroupés par matière dans un chapitre "Exercices généraux".
//
// Pourcentage de maîtrise d'un chapitre (cette définition est aussi affichée dans le dashboard) :
//   - on ne regarde que le DERNIER résultat de chaque exercice (progresser doit se voir) ;
//   - un exercice vaut 1 s'il est réussi, 0 s'il est raté (ou score/100 si un score a été donné) ;
//   - un exercice jamais tenté vaut 0 : le pourcentage dit "quelle part du chapitre je maîtrise" ;
//   - les exercices comptent selon leur niveau : niveau 1 = poids 1, niveau 2 = poids 2, etc.

export type CoursLigne = { id: number; titre: string; matiere: string };
export type ExerciceLigne = { id: number; niveau: number; matiere: string; coursId: number | null };
export type ResultatLigne = { exerciceId: number; reussi: boolean; score: number | null; creeLe: Date };

export type Statut = "sans_exercice" | "pas_commence" | "a_travailler" | "en_progres" | "acquis";
export type EtatExercice = "reussi" | "a_retravailler" | "pas_fait";

export type CaseExercice = {
  exercice_id: number;
  niveau: number;
  etat: EtatExercice;
  tentatives: number;
  score: number | null;
};

export type Chapitre = {
  cours_id: number | null; // null = "Exercices généraux" d'une matière
  titre: string;
  matiere: string;
  maitrise: number | null; // 0 à 100, null s'il n'y a aucun exercice
  statut: Statut;
  exercices_total: number;
  exercices_tentes: number;
  exercices_reussis: number;
  tentatives: number;
  derniere_activite: string | null;
  par_niveau: { niveau: number; total: number; reussis: number }[];
  cases: CaseExercice[];
};

export type MatiereTableau = { matiere: string; maitrise: number | null; chapitres: Chapitre[] };

export type TableauEtudiant = {
  genere_le: string;
  maitrise_globale: number | null;
  chapitres_total: number; // chapitres qui ont au moins un exercice
  chapitres_acquis: number;
  exercices_total: number;
  exercices_tentes: number;
  exercices_reussis: number;
  tentatives: number;
  matieres: MatiereTableau[];
};

export const SEUIL_ACQUIS = 70;
export const SEUIL_EN_PROGRES = 40;
export const TITRE_GENERAL = "Exercices généraux";

const cleMatiere = (m: string) => m.trim().toLocaleLowerCase("fr");
const poids = (niveau: number) => Math.max(1, Math.round(niveau));
const pourcent = (somme: number, poidsTotal: number) => (poidsTotal > 0 ? Math.round((somme / poidsTotal) * 100) : null);

export function statutDe(maitrise: number | null, tentes: number, total: number): Statut {
  if (total === 0 || maitrise === null) return "sans_exercice";
  if (tentes === 0) return "pas_commence";
  if (maitrise >= SEUIL_ACQUIS) return "acquis";
  if (maitrise >= SEUIL_EN_PROGRES) return "en_progres";
  return "a_travailler";
}

type Groupe = { coursId: number | null; titre: string; matiere: string; exercices: ExerciceLigne[] };
type Cumul = { somme: number; poids: number };

export function calculerTableau(
  cours: CoursLigne[],
  exercices: ExerciceLigne[],
  resultats: ResultatLigne[],
  maintenant: Date = new Date(),
): TableauEtudiant {
  // 1. Résultats par exercice, du plus ancien au plus récent.
  const parExercice = new Map<number, ResultatLigne[]>();
  for (const r of [...resultats].sort((a, b) => a.creeLe.getTime() - b.creeLe.getTime())) {
    parExercice.set(r.exerciceId, [...(parExercice.get(r.exerciceId) ?? []), r]);
  }

  // 2. Groupes : un par cours (même sans exercice), puis un "général" par matière pour les exercices orphelins.
  const groupes: Groupe[] = [...cours]
    .sort((a, b) => a.id - b.id)
    .map((c) => ({ coursId: c.id, titre: c.titre, matiere: c.matiere, exercices: [] }));
  const parCours = new Map(groupes.map((g) => [g.coursId, g]));
  const generaux = new Map<string, Groupe>();
  for (const e of [...exercices].sort((a, b) => a.niveau - b.niveau || a.id - b.id)) {
    const g = e.coursId !== null ? parCours.get(e.coursId) : undefined;
    if (g) {
      g.exercices.push(e);
    } else {
      const k = cleMatiere(e.matiere);
      const general = generaux.get(k) ?? { coursId: null, titre: TITRE_GENERAL, matiere: e.matiere.trim(), exercices: [] };
      general.exercices.push(e);
      generaux.set(k, general);
    }
  }
  groupes.push(...generaux.values());

  // 3. Calcul par chapitre, avec cumul par matière et global.
  const global: Cumul = { somme: 0, poids: 0 };
  const parMatiere = new Map<string, { nom: string; cumul: Cumul; chapitres: Chapitre[] }>();
  let tentesTotal = 0;
  let reussisTotal = 0;
  let exercicesTotal = 0;
  let tentativesTotal = 0;
  let chapitresTotal = 0;
  let chapitresAcquis = 0;

  for (const g of groupes) {
    const cumul: Cumul = { somme: 0, poids: 0 };
    const niveaux = new Map<number, { total: number; reussis: number }>();
    const cases: CaseExercice[] = [];
    let tentes = 0;
    let reussis = 0;
    let tentatives = 0;
    let derniere: Date | null = null;

    for (const e of g.exercices) {
      const hist = parExercice.get(e.id) ?? [];
      const dernier = hist[hist.length - 1];
      const valeur = !dernier
        ? 0
        : dernier.score !== null
          ? Math.min(1, Math.max(0, dernier.score / 100))
          : dernier.reussi
            ? 1
            : 0;
      const w = poids(e.niveau);
      cumul.somme += w * valeur;
      cumul.poids += w;
      tentatives += hist.length;
      if (dernier) {
        tentes += 1;
        if (!derniere || dernier.creeLe > derniere) derniere = dernier.creeLe;
      }
      if (dernier?.reussi) reussis += 1;
      const n = niveaux.get(e.niveau) ?? { total: 0, reussis: 0 };
      n.total += 1;
      if (dernier?.reussi) n.reussis += 1;
      niveaux.set(e.niveau, n);
      cases.push({
        exercice_id: e.id,
        niveau: e.niveau,
        etat: !dernier ? "pas_fait" : dernier.reussi ? "reussi" : "a_retravailler",
        tentatives: hist.length,
        score: dernier?.score ?? null,
      });
    }

    const maitrise = pourcent(cumul.somme, cumul.poids);
    const statut = statutDe(maitrise, tentes, g.exercices.length);
    const chapitre: Chapitre = {
      cours_id: g.coursId,
      titre: g.titre,
      matiere: g.matiere,
      maitrise,
      statut,
      exercices_total: g.exercices.length,
      exercices_tentes: tentes,
      exercices_reussis: reussis,
      tentatives,
      derniere_activite: derniere ? derniere.toISOString() : null,
      par_niveau: [...niveaux.entries()].sort(([a], [b]) => a - b).map(([niveau, v]) => ({ niveau, ...v })),
      cases,
    };

    const k = cleMatiere(g.matiere);
    const m = parMatiere.get(k) ?? { nom: g.matiere.trim(), cumul: { somme: 0, poids: 0 }, chapitres: [] };
    m.chapitres.push(chapitre);
    m.cumul.somme += cumul.somme;
    m.cumul.poids += cumul.poids;
    parMatiere.set(k, m);

    global.somme += cumul.somme;
    global.poids += cumul.poids;
    tentesTotal += tentes;
    reussisTotal += reussis;
    exercicesTotal += g.exercices.length;
    tentativesTotal += tentatives;
    if (g.exercices.length > 0) chapitresTotal += 1;
    if (statut === "acquis") chapitresAcquis += 1;
  }

  const matieres: MatiereTableau[] = [...parMatiere.values()]
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"))
    .map((m) => ({
      matiere: m.nom,
      maitrise: pourcent(m.cumul.somme, m.cumul.poids),
      chapitres: m.chapitres, // déjà dans l'ordre des cours, "généraux" en dernier
    }));

  return {
    genere_le: maintenant.toISOString(),
    maitrise_globale: pourcent(global.somme, global.poids),
    chapitres_total: chapitresTotal,
    chapitres_acquis: chapitresAcquis,
    exercices_total: exercicesTotal,
    exercices_tentes: tentesTotal,
    exercices_reussis: reussisTotal,
    tentatives: tentativesTotal,
    matieres,
  };
}
