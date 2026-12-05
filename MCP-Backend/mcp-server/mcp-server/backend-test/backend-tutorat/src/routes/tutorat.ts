import type { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { prisma } from "../db.js";
import { assurerEtudiant, trouverEtudiant } from "../lib/etudiants.js";
import { assurerMatiere, filtreMatiere, formaterSource } from "../lib/matieres.js";
import { coursQuery, difficulteBody, exercicesQuery, idParams } from "../lib/schemas.js";

// Depuis la v2 du schéma, "matiere" est une table. Le JSON renvoyé au MCP ne change PAS :
// "matiere" reste un texte (le nom de la matière). On ajoute seulement "source".

export async function tutoratRoutes(app: FastifyInstance) {
  // Route 8 : GET /etudiants/{id}/exercices?matiere=&niveau=
  app.get("/etudiants/:id/exercices", async (req) => {
    idParams.parse(req.params);
    const { matiere, niveau } = exercicesQuery.parse(req.query);
    // TODO (à décider avec l'équipe) : si "niveau" est absent, choisir selon les difficultés
    // de l'étudiant (voir le docstring de proposer_exercice). Pour l'instant : du plus facile au plus dur.
    const exercices = await prisma.exercice.findMany({
      where: { matiere: filtreMatiere(matiere), niveau },
      include: { matiere: true, document: true },
      orderBy: [{ niveau: "asc" }, { id: "asc" }],
      take: 20,
    });
    return exercices.map((e) => ({
      id: e.id,
      matiere: e.matiere.nom,
      niveau: e.niveau,
      enonce: e.enonce,
      source: formaterSource(e.document, e.page),
    }));
  });

  // Route 9 : GET /etudiants/{id}/difficultes
  app.get("/etudiants/:id/difficultes", async (req) => {
    const { id } = idParams.parse(req.params);
    const etudiant = await trouverEtudiant(id);
    if (!etudiant) return [];
    const difficultes = await prisma.difficulte.findMany({
      where: { etudiantId: etudiant.id },
      include: { matiere: true },
      orderBy: { creeLe: "asc" },
    });
    return difficultes.map((d) => ({ matiere: d.matiere.nom, notion: d.notion }));
  });

  // Route 10 : POST /etudiants/{id}/difficultes
  app.post("/etudiants/:id/difficultes", async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const corps = difficulteBody.parse(req.body);
    const etudiant = await assurerEtudiant(id);
    // Retrouve la matière ("electronique" -> "Électronique analogique"), ou la crée.
    const matiere = await assurerMatiere(corps.matiere);
    // upsert : si la même difficulté est déjà enregistrée, on ne crée pas de doublon.
    const difficulte = await prisma.difficulte.upsert({
      where: {
        etudiantId_matiereId_notion: { etudiantId: etudiant.id, matiereId: matiere.id, notion: corps.notion },
      },
      update: {},
      create: { etudiantId: etudiant.id, matiereId: matiere.id, notion: corps.notion },
    });
    return reply.code(201).send({ matiere: matiere.nom, notion: difficulte.notion });
  });

  // Route 11 : GET /cours?recherche=&matiere=
  app.get("/cours", async (req) => {
    const { recherche, matiere } = coursQuery.parse(req.query);
    // Chaque mot de la recherche doit apparaître dans le titre, le résumé OU le contenu.
    // C'est volontairement simple ; plus tard : recherche plein texte PostgreSQL ou embeddings (RAG).
    const mots = (recherche ?? "").split(/\s+/).filter(Boolean).slice(0, 6);
    const where: Prisma.CoursWhereInput = {
      ...(matiere ? { matiere: filtreMatiere(matiere) } : {}),
      AND: mots.map((mot) => ({
        OR: [
          { titre: { contains: mot, mode: "insensitive" } },
          { resume: { contains: mot, mode: "insensitive" } },
          { contenu: { contains: mot, mode: "insensitive" } },
        ],
      })),
    };
    const cours = await prisma.cours.findMany({
      where,
      include: { matiere: true, document: true },
      // Par document puis dans l'ordre de lecture : le cours théorique (importé en 1er) avant les labos.
      orderBy: [{ matiereId: "asc" }, { documentId: "asc" }, { ordre: "asc" }, { id: "asc" }],
      take: 20,
    });
    return cours.map((c) => ({
      id: c.id,
      titre: c.titre,
      matiere: c.matiere.nom,
      resume: c.resume,
      chapitre: c.chapitre,
      source: formaterSource(c.document, c.pageDebut, c.pageFin),
    }));
  });
}
