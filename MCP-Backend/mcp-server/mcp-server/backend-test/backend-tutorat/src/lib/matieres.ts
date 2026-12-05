import type { Prisma } from "@prisma/client";
import { prisma } from "../db.js";

// Le LLM écrit la matière comme il veut : "Électronique", "electronique", "ELO1"...
// On compare donc une version "normalisée" : minuscules, sans accents, espaces simples.
// ATTENTION : même règle que la fonction SQL cle_matiere() de la migration 20261124150000.

/** "  Électronique   Analogique " -> "electronique analogique" */
export function normaliserMatiere(texte: string): string {
  return texte
    .normalize("NFD") // "é" devient "e" + accent séparé...
    .replace(/[̀-ͯ]/g, "") // ...et on enlève l'accent
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Filtre Prisma pour retrouver une matière à partir de ce qu'a écrit l'utilisateur.
 * "contains" : "électronique" trouve aussi "Électronique analogique".
 */
export function filtreMatiere(texte: string): Prisma.MatiereWhereInput {
  return {
    OR: [{ cle: { contains: normaliserMatiere(texte) } }, { code: { equals: texte.trim(), mode: "insensitive" } }],
  };
}

/** Écriture : renvoie la matière correspondante, ou la crée si elle n'existe pas encore. */
export async function assurerMatiere(texte: string) {
  const cle = normaliserMatiere(texte);
  // D'abord une correspondance EXACTE (nom ou code) : on ne veut pas que "réseau"
  // tombe par hasard sur une autre matière qui contient ce mot.
  const existante = await prisma.matiere.findFirst({
    where: { OR: [{ cle }, { code: { equals: texte.trim(), mode: "insensitive" } }] },
  });
  if (existante) return existante;
  // Sinon, si UNE SEULE matière contient ce texte ("électronique" -> "Électronique analogique"),
  // c'est sûrement celle-là. S'il y en a plusieurs, on ne devine pas : on crée.
  const proches = await prisma.matiere.findMany({ where: filtreMatiere(texte), take: 2 });
  if (proches.length === 1) return proches[0]!;
  const nom = texte.trim().replace(/\s+/g, " ");
  return prisma.matiere.create({ data: { nom: nom.charAt(0).toUpperCase() + nom.slice(1), cle } });
}

/** "Electronique 1 Cours v2.6.pdf, p. 28-30" : pour que le LLM puisse citer sa source. */
export function formaterSource(
  document: { fichier: string } | null | undefined,
  pageDebut?: number | null,
  pageFin?: number | null,
): string | null {
  if (!document) return null;
  if (pageDebut == null) return document.fichier;
  const pages = pageFin != null && pageFin !== pageDebut ? `${pageDebut}-${pageFin}` : `${pageDebut}`;
  return `${document.fichier}, p. ${pages}`;
}
