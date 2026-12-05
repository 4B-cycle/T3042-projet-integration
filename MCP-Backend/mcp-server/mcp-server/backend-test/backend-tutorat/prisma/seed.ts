// Données de la base :  npm run db:seed
// On peut relancer ce script autant de fois qu'on veut : il ne crée pas de doublons.
// Les exercices sont rattachés à leur chapitre (cours) pour le dashboard de progression.
import type { Prisma } from "@prisma/client";
import { prisma } from "../src/db.js"; // le même client Prisma que l'application
import { normaliserMatiere } from "../src/lib/matieres.js";
import * as electronique from "./donnees/electronique-analogique.js";

/** Crée la matière si elle n'existe pas encore (retrouvée par sa clé normalisée). */
function matiere(tx: Prisma.TransactionClient, nom: string, code?: string) {
  const cle = normaliserMatiere(nom);
  return tx.matiere.upsert({ where: { cle }, update: { code }, create: { nom, cle, code } });
}

// Données de démonstration saisies à la main (sans PDF source).
// "chapitre" = titre du cours auquel l'exercice appartient (pour le dashboard).
const COURS_DEMO = [
  { titre: "Le modèle OSI", matiere: "Réseau", resume: "Les 7 couches du modèle OSI et le rôle de chacune." },
  { titre: "Adressage IPv4 et masques de sous-réseau", matiere: "Réseau", resume: "Notation CIDR, calcul de masques et découpage en sous-réseaux." },
  { titre: "Introduction à SQL", matiere: "Base de données", resume: "SELECT, WHERE, JOIN et GROUP BY." },
];

const EXERCICES_DEMO = [
  { chapitre: "Le modèle OSI", niveau: 1, enonce: "Cite les 7 couches du modèle OSI dans l'ordre, de la couche physique à la couche application." },
  { chapitre: "Le modèle OSI", niveau: 1, enonce: "À quelle couche du modèle OSI travaille un routeur, et un commutateur (switch) ?" },
  { chapitre: "Le modèle OSI", niveau: 2, enonce: "Explique ce qu'est l'encapsulation et ce que devient un message HTTP lorsqu'il descend les couches." },
  { chapitre: "Adressage IPv4 et masques de sous-réseau", niveau: 1, enonce: "Écris le masque de sous-réseau correspondant à /24 en notation décimale pointée." },
  { chapitre: "Adressage IPv4 et masques de sous-réseau", niveau: 2, enonce: "Calcule le masque correspondant à /26 et le nombre d'hôtes utilisables." },
  { chapitre: "Adressage IPv4 et masques de sous-réseau", niveau: 3, enonce: "Découpe 192.168.10.0/24 en 4 sous-réseaux de même taille et donne la plage de chacun." },
  { chapitre: "Introduction à SQL", niveau: 1, enonce: "Écris une requête SELECT qui affiche tous les étudiants dont le nom commence par « M »." },
  { chapitre: "Introduction à SQL", niveau: 2, enonce: "Écris une requête avec JOIN qui affiche, pour chaque étudiant, le titre des cours auxquels il est inscrit." },
  { chapitre: "Introduction à SQL", niveau: 3, enonce: "Écris une requête GROUP BY ... HAVING qui liste les cours ayant plus de 20 inscrits." },
];

/**
 * Chaque cours / exercice de démo est d'abord RECHERCHÉ (par son titre / son énoncé) puis créé
 * seulement s'il manque : relancer le seed ne crée pas de doublons et complète une ancienne base.
 */
async function donneesDeDemo(tx: Prisma.TransactionClient) {
  const idParTitre = new Map<string, { id: number; matiereId: number }>();
  for (const c of COURS_DEMO) {
    const { id: matiereId } = await matiere(tx, c.matiere);
    const cours =
      (await tx.cours.findFirst({ where: { titre: c.titre, documentId: null } })) ??
      (await tx.cours.create({ data: { titre: c.titre, resume: c.resume, matiereId } }));
    idParTitre.set(c.titre, { id: cours.id, matiereId: cours.matiereId });
  }

  for (const e of EXERCICES_DEMO) {
    const chapitre = idParTitre.get(e.chapitre)!; // tous les chapitres sont dans COURS_DEMO
    const existant = await tx.exercice.findFirst({ where: { enonce: e.enonce, documentId: null } });
    if (!existant) {
      await tx.exercice.create({ data: { niveau: e.niveau, enonce: e.enonce, matiereId: chapitre.matiereId, coursId: chapitre.id } });
    } else if (existant.coursId !== chapitre.id) {
      await tx.exercice.update({ where: { id: existant.id }, data: { coursId: chapitre.id } });
    }
  }
}

/**
 * Importe un document (PDF) avec ses notions et ses exercices.
 * Stratégie simple : si le document existe déjà, on supprime ses anciennes notions
 * et ses anciens exercices puis on les recrée. Modifier le fichier de données puis
 * relancer le seed suffit donc à mettre la base à jour.
 */
async function importerDocument(
  tx: Prisma.TransactionClient,
  matiereId: number,
  doc: electronique.DonneesDocument,
) {
  const infos = { titre: doc.titre, type: doc.type, nbPages: doc.nbPages, auteurs: doc.auteurs, matiereId };
  const document = await tx.document.upsert({
    where: { fichier: doc.fichier },
    update: infos,
    create: { ...infos, fichier: doc.fichier },
  });
  await tx.exercice.deleteMany({ where: { documentId: document.id } });
  await tx.cours.deleteMany({ where: { documentId: document.id } });

  const idParCle = new Map<string, number>(); // "zener" -> id du cours en base
  for (const [ordre, c] of doc.cours.entries()) {
    const cours = await tx.cours.create({
      data: {
        titre: c.titre,
        resume: c.resume,
        contenu: c.contenu,
        chapitre: c.chapitre,
        ordre,
        pageDebut: c.pageDebut,
        pageFin: c.pageFin,
        matiereId,
        documentId: document.id,
      },
    });
    idParCle.set(c.cle, cours.id);
  }
  return { document, idParCle };
}

async function main() {
  await prisma.$transaction(
    async (tx) => {
      await donneesDeDemo(tx);

      // --- Électronique analogique (dossier data/) ---
      const elo = await matiere(tx, electronique.matiere.nom, electronique.matiere.code);
      // 1er passage : les documents et leurs notions (les exercices peuvent viser
      // une notion d'un AUTRE document, ex. les exos supp. visent le cours théorique).
      const importes = [];
      for (const doc of electronique.documents) importes.push(await importerDocument(tx, elo.id, doc));
      const toutesLesNotions = new Map(importes.flatMap((i) => [...i.idParCle]));

      // 2e passage : les exercices, reliés à leur notion.
      for (const [i, doc] of electronique.documents.entries()) {
        for (const e of doc.exercices) {
          const coursId = e.cours ? toutesLesNotions.get(e.cours) : undefined;
          if (e.cours && coursId === undefined) throw new Error(`Notion inconnue « ${e.cours} » (${doc.fichier})`);
          await tx.exercice.create({
            data: { niveau: e.niveau, enonce: e.enonce, page: e.page, matiereId: elo.id, coursId, documentId: importes[i]!.document.id },
          });
        }
      }
    },
    { timeout: 60_000 }, // beaucoup d'insertions : on laisse plus que les 5 s par défaut
  );

  const [matieres, documents, cours, exercices] = await Promise.all([
    prisma.matiere.count(),
    prisma.document.count(),
    prisma.cours.count(),
    prisma.exercice.count(),
  ]);
  console.log(`Seed OK : ${matieres} matières, ${documents} documents, ${cours} notions de cours, ${exercices} exercices.`);
}

main()
  .catch((erreur) => {
    console.error(erreur);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
