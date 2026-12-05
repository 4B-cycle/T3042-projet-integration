import { beforeEach, describe, expect, it, vi } from "vitest";
import { assurerMatiere, filtreMatiere, formaterSource, normaliserMatiere } from "../src/lib/matieres.js";
import { prismaMock, resetPrismaMock } from "./mocks/db.js";

vi.mock("../src/db.js", async () => ({ prisma: (await import("./mocks/db.js")).prismaMock }));

const elo = { id: 3, nom: "Électronique analogique", cle: "electronique analogique", code: "ELO1" };

describe("lib/matieres", () => {
  beforeEach(() => resetPrismaMock());

  describe("normaliserMatiere", () => {
    it.each([
      ["Électronique Analogique", "electronique analogique"],
      ["  réseau  ", "reseau"],
      ["BASE   DE\tDONNÉES", "base de donnees"],
      ["ça été où", "ca ete ou"],
    ])("%j -> %j", (entree, attendu) => {
      expect(normaliserMatiere(entree)).toBe(attendu);
    });
  });

  it("filtreMatiere cherche dans la clé normalisée OU le code exact", () => {
    expect(filtreMatiere(" Électronique ")).toEqual({
      OR: [{ cle: { contains: "electronique" } }, { code: { equals: "Électronique", mode: "insensitive" } }],
    });
  });

  describe("assurerMatiere", () => {
    it("renvoie la matière trouvée exactement (nom ou code), sans rien créer", async () => {
      prismaMock.matiere.findFirst.mockResolvedValue(elo);
      expect(await assurerMatiere("elo1")).toBe(elo);
      expect(prismaMock.matiere.findFirst).toHaveBeenCalledWith({
        where: { OR: [{ cle: "elo1" }, { code: { equals: "elo1", mode: "insensitive" } }] },
      });
      expect(prismaMock.matiere.create).not.toHaveBeenCalled();
    });

    it("sinon, prend la SEULE matière qui contient le texte", async () => {
      prismaMock.matiere.findFirst.mockResolvedValue(null);
      prismaMock.matiere.findMany.mockResolvedValue([elo]);
      expect(await assurerMatiere("electronique")).toBe(elo);
      expect(prismaMock.matiere.create).not.toHaveBeenCalled();
    });

    it("crée la matière si aucune ou plusieurs correspondent (on ne devine pas)", async () => {
      prismaMock.matiere.findFirst.mockResolvedValue(null);
      prismaMock.matiere.findMany.mockResolvedValue([elo, { ...elo, id: 4 }]);
      prismaMock.matiere.create.mockResolvedValue({ id: 5 });
      await assurerMatiere("  électronique   numérique ");
      expect(prismaMock.matiere.create).toHaveBeenCalledWith({
        data: { nom: "Électronique numérique", cle: "electronique numerique" },
      });
    });
  });

  describe("formaterSource", () => {
    const doc = { fichier: "cours.pdf" };
    it.each([
      [null, undefined, undefined, null],
      [doc, null, null, "cours.pdf"],
      [doc, 28, null, "cours.pdf, p. 28"],
      [doc, 28, 28, "cours.pdf, p. 28"],
      [doc, 37, 39, "cours.pdf, p. 37-39"],
    ])("%j p.%j-%j -> %j", (document, debut, fin, attendu) => {
      expect(formaterSource(document, debut, fin)).toBe(attendu);
    });
  });
});
