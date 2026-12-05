import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "./mocks/db.js";
import { AUTH, creerApp, type App } from "./helpers.js";

vi.mock("../src/db.js", async () => ({ prisma: (await import("./mocks/db.js")).prismaMock }));

const etudiant = { id: 1, openwebuiId: "alice", creeLe: new Date() };
// Depuis la v2, "matiere" est une table : Prisma renvoie un objet (grâce à include).
const reseau = { id: 1, nom: "Réseau", cle: "reseau", code: null };
const filtreReseau = {
  OR: [{ cle: { contains: "reseau" } }, { code: { equals: "réseau", mode: "insensitive" } }],
};

describe("routes tutorat", () => {
  let app: App;
  beforeAll(async () => { app = await creerApp(); });
  afterAll(async () => { await app.close(); });
  beforeEach(() => resetPrismaMock());

  // ---------- Exercices ----------
  describe("GET /etudiants/:id/exercices", () => {
    const exercices = [
      { id: 1, matiere: reseau, niveau: 1, enonce: "Masque /24", document: null, page: null },
      { id: 2, matiere: reseau, niveau: 2, enonce: "Masque /26", document: { fichier: "reseau.pdf" }, page: 12 },
    ];

    it("renvoie les exercices d'une matière (même JSON qu'en v1 + source), sans filtre de niveau", async () => {
      prismaMock.exercice.findMany.mockResolvedValue(exercices);
      const r = await app.inject({ method: "GET", url: "/etudiants/alice/exercices?matiere=r%C3%A9seau", headers: AUTH });
      expect(r.statusCode).toBe(200);
      expect(r.json()).toEqual([
        { id: 1, matiere: "Réseau", niveau: 1, enonce: "Masque /24", source: null },
        { id: 2, matiere: "Réseau", niveau: 2, enonce: "Masque /26", source: "reseau.pdf, p. 12" },
      ]);
      expect(prismaMock.exercice.findMany).toHaveBeenCalledWith({
        where: { matiere: filtreReseau, niveau: undefined },
        include: { matiere: true, document: true },
        orderBy: [{ niveau: "asc" }, { id: "asc" }],
        take: 20,
      });
    });

    it("filtre par niveau quand il est fourni (converti en nombre)", async () => {
      prismaMock.exercice.findMany.mockResolvedValue([exercices[1]]);
      const r = await app.inject({
        method: "GET",
        url: "/etudiants/alice/exercices?matiere=r%C3%A9seau&niveau=2",
        headers: AUTH,
      });
      expect(r.statusCode).toBe(200);
      expect(prismaMock.exercice.findMany.mock.calls[0]![0].where.niveau).toBe(2);
    });

    it.each([
      ["matiere absente", "/etudiants/alice/exercices"],
      ["matiere vide", "/etudiants/alice/exercices?matiere="],
      ["niveau trop grand", "/etudiants/alice/exercices?matiere=sql&niveau=4"],
      ["niveau à 0", "/etudiants/alice/exercices?matiere=sql&niveau=0"],
      ["niveau non numérique", "/etudiants/alice/exercices?matiere=sql&niveau=facile"],
    ])("renvoie 400 : %s", async (_nom, url) => {
      const r = await app.inject({ method: "GET", url, headers: AUTH });
      expect(r.statusCode).toBe(400);
      expect(prismaMock.exercice.findMany).not.toHaveBeenCalled();
    });
  });

  it("renvoie 403 si l'{id} n'est pas celui de l'étudiant connecté", async () => {
    const r = await app.inject({ method: "GET", url: "/etudiants/al%20ice/exercices?matiere=sql", headers: AUTH });
    expect(r.statusCode).toBe(403);
    expect(prismaMock.exercice.findMany).not.toHaveBeenCalled();
  });

  // ---------- Difficultés ----------
  describe("GET /etudiants/:id/difficultes", () => {
    it("renvoie [] si l'étudiant est inconnu", async () => {
      prismaMock.etudiant.findUnique.mockResolvedValue(null);
      const r = await app.inject({ method: "GET", url: "/etudiants/alice/difficultes", headers: AUTH });
      expect(r.statusCode).toBe(200);
      expect(r.json()).toEqual([]);
    });

    it("renvoie uniquement matiere et notion", async () => {
      prismaMock.etudiant.findUnique.mockResolvedValue(etudiant);
      prismaMock.difficulte.findMany.mockResolvedValue([
        { id: 1, etudiantId: 1, matiereId: 1, matiere: reseau, notion: "CIDR", creeLe: new Date() },
      ]);
      const r = await app.inject({ method: "GET", url: "/etudiants/alice/difficultes", headers: AUTH });
      expect(r.statusCode).toBe(200);
      expect(r.json()).toEqual([{ matiere: "Réseau", notion: "CIDR" }]);
      expect(prismaMock.difficulte.findMany).toHaveBeenCalledWith({
        where: { etudiantId: 1 },
        include: { matiere: true },
        orderBy: { creeLe: "asc" },
      });
    });
  });

  describe("POST /etudiants/:id/difficultes", () => {
    it("enregistre une difficulté (201) via upsert, sans doublon, dans la matière existante", async () => {
      prismaMock.etudiant.upsert.mockResolvedValue(etudiant);
      prismaMock.matiere.findFirst.mockResolvedValue(reseau); // "RESEAU" retrouve "Réseau"
      prismaMock.difficulte.upsert.mockResolvedValue({
        id: 1, etudiantId: 1, matiereId: 1, notion: "CIDR", creeLe: new Date(),
      });
      const r = await app.inject({
        method: "POST",
        url: "/etudiants/alice/difficultes",
        headers: AUTH,
        payload: { matiere: " RESEAU ", notion: "CIDR" },
      });
      expect(r.statusCode).toBe(201);
      expect(r.json()).toEqual({ matiere: "Réseau", notion: "CIDR" });
      expect(prismaMock.matiere.create).not.toHaveBeenCalled();
      expect(prismaMock.difficulte.upsert).toHaveBeenCalledWith({
        where: { etudiantId_matiereId_notion: { etudiantId: 1, matiereId: 1, notion: "CIDR" } },
        update: {},
        create: { etudiantId: 1, matiereId: 1, notion: "CIDR" },
      });
    });

    it("crée la matière si elle n'existe pas encore", async () => {
      prismaMock.etudiant.upsert.mockResolvedValue(etudiant);
      prismaMock.matiere.findFirst.mockResolvedValue(null);
      prismaMock.matiere.findMany.mockResolvedValue([]);
      prismaMock.matiere.create.mockResolvedValue({ id: 9, nom: "Python", cle: "python", code: null });
      prismaMock.difficulte.upsert.mockResolvedValue({ id: 2, etudiantId: 1, matiereId: 9, notion: "listes", creeLe: new Date() });
      const r = await app.inject({
        method: "POST",
        url: "/etudiants/alice/difficultes",
        headers: AUTH,
        payload: { matiere: "python", notion: "listes" },
      });
      expect(r.statusCode).toBe(201);
      expect(r.json()).toEqual({ matiere: "Python", notion: "listes" });
      expect(prismaMock.matiere.create).toHaveBeenCalledWith({ data: { nom: "Python", cle: "python" } });
    });

    it.each([
      ["notion absente", { matiere: "réseau" }],
      ["matiere vide", { matiere: "  ", notion: "CIDR" }],
      ["notion trop longue", { matiere: "réseau", notion: "x".repeat(201) }],
    ])("renvoie 400 : %s", async (_nom, payload) => {
      const r = await app.inject({ method: "POST", url: "/etudiants/alice/difficultes", headers: AUTH, payload });
      expect(r.statusCode).toBe(400);
      expect(prismaMock.difficulte.upsert).not.toHaveBeenCalled();
    });
  });

  // ---------- Cours ----------
  describe("GET /cours", () => {
    const cours = [
      {
        id: 1, titre: "Le modèle OSI", matiere: reseau, resume: "Les 7 couches.",
        chapitre: null, document: null, pageDebut: null, pageFin: null,
      },
      {
        id: 2, titre: "Diode Zener", matiere: { ...reseau, nom: "Électronique analogique" }, resume: "Régulation.",
        chapitre: "Chapitre 2", document: { fichier: "cours.pdf" }, pageDebut: 37, pageFin: 39,
      },
    ];

    it("sans paramètre : aucun filtre, limité à 20 résultats, avec la source", async () => {
      prismaMock.cours.findMany.mockResolvedValue(cours);
      const r = await app.inject({ method: "GET", url: "/cours", headers: AUTH });
      expect(r.statusCode).toBe(200);
      expect(r.json()).toEqual([
        { id: 1, titre: "Le modèle OSI", matiere: "Réseau", resume: "Les 7 couches.", chapitre: null, source: null },
        {
          id: 2, titre: "Diode Zener", matiere: "Électronique analogique", resume: "Régulation.",
          chapitre: "Chapitre 2", source: "cours.pdf, p. 37-39",
        },
      ]);
      expect(prismaMock.cours.findMany).toHaveBeenCalledWith({
        where: { AND: [] },
        include: { matiere: true, document: true },
        orderBy: [{ matiereId: "asc" }, { documentId: "asc" }, { ordre: "asc" }, { id: "asc" }],
        take: 20,
      });
    });

    it("filtre par matière (sans tenir compte des accents ni de la casse)", async () => {
      prismaMock.cours.findMany.mockResolvedValue([]);
      await app.inject({ method: "GET", url: "/cours?matiere=r%C3%A9seau", headers: AUTH });
      expect(prismaMock.cours.findMany.mock.calls[0]![0].where.matiere).toEqual(filtreReseau);
    });

    it("chaque mot de la recherche doit se trouver dans le titre, le résumé OU le contenu", async () => {
      prismaMock.cours.findMany.mockResolvedValue([]);
      await app.inject({ method: "GET", url: "/cours?recherche=mod%C3%A8le%20osi", headers: AUTH });
      const ou = (mot: string) => ({
        OR: [
          { titre: { contains: mot, mode: "insensitive" } },
          { resume: { contains: mot, mode: "insensitive" } },
          { contenu: { contains: mot, mode: "insensitive" } },
        ],
      });
      expect(prismaMock.cours.findMany.mock.calls[0]![0].where.AND).toEqual([ou("modèle"), ou("osi")]);
    });

    it("ignore les espaces multiples et limite la recherche à 6 mots", async () => {
      prismaMock.cours.findMany.mockResolvedValue([]);
      await app.inject({ method: "GET", url: "/cours?recherche=a%20%20b%20c%20d%20e%20f%20g%20h", headers: AUTH });
      expect(prismaMock.cours.findMany.mock.calls[0]![0].where.AND).toHaveLength(6);
    });

    it("renvoie 400 si la recherche dépasse 200 caractères", async () => {
      const r = await app.inject({ method: "GET", url: `/cours?recherche=${"x".repeat(201)}`, headers: AUTH });
      expect(r.statusCode).toBe(400);
    });
  });
});
