import {
  type Point,
  type SchemaCircuitData,
  type TypeComposant,
  obtenirBrochesAbsolues,
} from "./types.js";

const EPSILON = 1e-9;

export class UnionFind {
  private readonly parent: number[];
  private readonly rank: number[];

  constructor(taille: number) {
    this.parent = Array.from({ length: taille }, (_, i) => i);
    this.rank = new Array<number>(taille).fill(0);
  }

  find(x: number): number {
    let racine = x;
    while (this.parent[racine] !== racine) {
      racine = this.parent[racine]!;
    }
    let courant = x;
    while (courant !== racine) {
      const suivant = this.parent[courant]!;
      this.parent[courant] = racine;
      courant = suivant;
    }
    return racine;
  }

  union(a: number, b: number): void {
    const racineA = this.find(a);
    const racineB = this.find(b);
    if (racineA === racineB) return;

    const rangA = this.rank[racineA]!;
    const rangB = this.rank[racineB]!;
    if (rangA < rangB) {
      this.parent[racineA] = racineB;
    } else if (rangA > rangB) {
      this.parent[racineB] = racineA;
    } else {
      this.parent[racineB] = racineA;
      this.rank[racineA] = rangA + 1;
    }
  }

  connected(a: number, b: number): boolean {
    return this.find(a) === this.find(b);
  }
}

export interface ConnexionBroche {
  composantId: string;
  typeComposant: TypeComposant;
  broche: string;
}

export interface NoeudElectrique {
  id: string;
  connexions: ConnexionBroche[];
}

export interface Netlist {
  noeuds: NoeudElectrique[];
  brocheVersNoeud: Record<string, string>;
  brochesFlottantes: ConnexionBroche[];
}

export function cleBroche(composantId: string, broche: string): string {
  return `${composantId}:${broche}`;
}

function clePoint(p: Point): string {
  return `${p.x + 0},${p.y + 0}`;
}

export function pointSurSegment(p: Point, a: Point, b: Point): boolean {
  const minX = Math.min(a.x, b.x) - EPSILON;
  const maxX = Math.max(a.x, b.x) + EPSILON;
  const minY = Math.min(a.y, b.y) - EPSILON;
  const maxY = Math.max(a.y, b.y) + EPSILON;

  if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) {
    return false;
  }

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) <= EPSILON && Math.abs(dy) <= EPSILON) {
    return Math.abs(p.x - a.x) <= EPSILON && Math.abs(p.y - a.y) <= EPSILON;
  }

  // Produit vectoriel nul => points colinéaires
  const cross = (p.x - a.x) * dy - (p.y - a.y) * dx;
  const longueur = Math.hypot(dx, dy);
  return Math.abs(cross) / longueur <= EPSILON;
}

interface SommetBroche {
  kind: "broche";
  index: number;
  pos: Point;
  connexion: ConnexionBroche;
}

interface SommetFil {
  kind: "fil";
  index: number;
  pos: Point;
  filId: string;
}

type Sommet = SommetBroche | SommetFil;

export function extraireNetlist(schema: SchemaCircuitData): Netlist {
  const sommets: Sommet[] = [];
  const sommetsBroches: SommetBroche[] = [];
  const segmentsFils: Array<{ filId: string; a: Point; b: Point; indexA: number }> = [];

  for (const composant of schema.composants) {
    for (const broche of obtenirBrochesAbsolues(composant)) {
      const index = sommets.length;
      const sommet: SommetBroche = {
        kind: "broche",
        index,
        pos: broche.position,
        connexion: {
          composantId: composant.id,
          typeComposant: composant.type,
          broche: broche.nom,
        },
      };
      sommets.push(sommet);
      sommetsBroches.push(sommet);
    }
  }

  const indicesParFil: number[][] = [];
  for (const fil of schema.fils) {
    const indices: number[] = [];
    for (const pt of fil.points) {
      const index = sommets.length;
      sommets.push({
        kind: "fil",
        index,
        pos: pt,
        filId: fil.id,
      });
      indices.push(index);
    }
    indicesParFil.push(indices);

    for (let i = 0; i < fil.points.length - 1; i++) {
      const a = fil.points[i]!;
      const b = fil.points[i + 1]!;
      const indexA = indices[i]!;
      segmentsFils.push({ filId: fil.id, a, b, indexA });
    }
  }

  const uf = new UnionFind(sommets.length);

  // 1. Points consécutifs d'un même fil
  for (const indices of indicesParFil) {
    for (let i = 0; i < indices.length - 1; i++) {
      uf.union(indices[i]!, indices[i + 1]!);
    }
  }

  // 2. Sommets partageant exactement les mêmes coordonnées
  const parCoordonnees = new Map<string, number>();
  for (const sommet of sommets) {
    const cle = clePoint(sommet.pos);
    const existant = parCoordonnees.get(cle);
    if (existant !== undefined) {
      uf.union(existant, sommet.index);
    } else {
      parCoordonnees.set(cle, sommet.index);
    }
  }

  // 3. Jonctions en T : broche ou point d'un autre fil posé sur un segment
  for (const seg of segmentsFils) {
    for (const sommet of sommets) {
      if (sommet.kind === "fil" && sommet.filId === seg.filId) {
        continue;
      }
      if (pointSurSegment(sommet.pos, seg.a, seg.b)) {
        uf.union(seg.indexA, sommet.index);
      }
    }
  }

  // 4. Regrouper les broches par racine Union-Find
  const groupes = new Map<number, ConnexionBroche[]>();
  for (const sb of sommetsBroches) {
    const racine = uf.find(sb.index);
    const liste = groupes.get(racine);
    if (liste) {
      liste.push(sb.connexion);
    } else {
      groupes.set(racine, [sb.connexion]);
    }
  }

  // Tri déterministe des connexions dans chaque nœud, puis des nœuds eux-mêmes
  const listesTriees = Array.from(groupes.values()).map((connexions) =>
    [...connexions].sort((a, b) => {
      const cmpComp = a.composantId.localeCompare(b.composantId);
      if (cmpComp !== 0) return cmpComp;
      return a.broche.localeCompare(b.broche);
    }),
  );

  listesTriees.sort((a, b) => {
    const firstA = a[0]!;
    const firstB = b[0]!;
    const cmpComp = firstA.composantId.localeCompare(firstB.composantId);
    if (cmpComp !== 0) return cmpComp;
    return firstA.broche.localeCompare(firstB.broche);
  });

  const noeuds: NoeudElectrique[] = [];
  const brocheVersNoeud: Record<string, string> = {};
  const brochesFlottantes: ConnexionBroche[] = [];

  listesTriees.forEach((connexions, idx) => {
    const nodeId = `N${idx + 1}`;
    noeuds.push({ id: nodeId, connexions });
    for (const conn of connexions) {
      brocheVersNoeud[cleBroche(conn.composantId, conn.broche)] = nodeId;
      if (connexions.length < 2) {
        brochesFlottantes.push(conn);
      }
    }
  });

  return {
    noeuds,
    brocheVersNoeud,
    brochesFlottantes,
  };
}
