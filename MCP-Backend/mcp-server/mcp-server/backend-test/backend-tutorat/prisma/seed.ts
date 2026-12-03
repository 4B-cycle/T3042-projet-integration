// Données de test :  npm run db:seed
// Peut être relancé sans risque : chaque cours et chaque exercice est retrouvé (par son titre / son énoncé)
// avant d'être créé, et les exercices sont rattachés à leur chapitre (cours) pour le dashboard.
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const COURS = [
  { titre: "Le modèle OSI", matiere: "réseau", resume: "Les 7 couches du modèle OSI et le rôle de chacune." },
  { titre: "Adressage IPv4 et masques de sous-réseau", matiere: "réseau", resume: "Notation CIDR, calcul de masques et découpage en sous-réseaux." },
  { titre: "Introduction à SQL", matiere: "base de données", resume: "SELECT, WHERE, JOIN et GROUP BY." },
];

// "chapitre" = titre du cours auquel l'exercice appartient.
const EXERCICES = [
  { chapitre: "Le modèle OSI", matiere: "réseau", niveau: 1, enonce: "Cite les 7 couches du modèle OSI dans l'ordre, de la couche physique à la couche application." },
  { chapitre: "Le modèle OSI", matiere: "réseau", niveau: 1, enonce: "À quelle couche du modèle OSI travaille un routeur, et un commutateur (switch) ?" },
  { chapitre: "Le modèle OSI", matiere: "réseau", niveau: 2, enonce: "Explique ce qu'est l'encapsulation et ce que devient un message HTTP lorsqu'il descend les couches." },
  { chapitre: "Adressage IPv4 et masques de sous-réseau", matiere: "réseau", niveau: 1, enonce: "Écris le masque de sous-réseau correspondant à /24 en notation décimale pointée." },
  { chapitre: "Adressage IPv4 et masques de sous-réseau", matiere: "réseau", niveau: 2, enonce: "Calcule le masque correspondant à /26 et le nombre d'hôtes utilisables." },
  { chapitre: "Adressage IPv4 et masques de sous-réseau", matiere: "réseau", niveau: 3, enonce: "Découpe 192.168.10.0/24 en 4 sous-réseaux de même taille et donne la plage de chacun." },
  { chapitre: "Introduction à SQL", matiere: "base de données", niveau: 1, enonce: "Écris une requête SELECT qui affiche tous les étudiants dont le nom commence par « M »." },
  { chapitre: "Introduction à SQL", matiere: "base de données", niveau: 2, enonce: "Écris une requête avec JOIN qui affiche, pour chaque étudiant, le titre des cours auxquels il est inscrit." },
  { chapitre: "Introduction à SQL", matiere: "base de données", niveau: 3, enonce: "Écris une requête GROUP BY ... HAVING qui liste les cours ayant plus de 20 inscrits." },
];

async function main() {
  const idParTitre = new Map<string, number>();
  for (const c of COURS) {
    const existant = (await prisma.cours.findFirst({ where: { titre: c.titre } })) ?? (await prisma.cours.create({ data: c }));
    idParTitre.set(c.titre, existant.id);
  }

  for (const e of EXERCICES) {
    const coursId = idParTitre.get(e.chapitre) ?? null;
    const { chapitre: _chapitre, ...donnees } = e;
    const existant = await prisma.exercice.findFirst({ where: { enonce: e.enonce } });
    if (existant) {
      if (existant.coursId !== coursId) await prisma.exercice.update({ where: { id: existant.id }, data: { coursId } });
    } else {
      await prisma.exercice.create({ data: { ...donnees, coursId } });
    }
  }
}

main().finally(() => prisma.$disconnect());
