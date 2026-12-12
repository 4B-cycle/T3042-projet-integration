import { obtenirBrochesAbsolues } from "./components.js";

const EPSILON = 1e-9;

export class UnionFind {
  constructor(taille) {
    this.parent = Array.from({ length: taille }, (_, i) => i);
    this.rank = new Array(taille).fill(0);
  }

  find(x) {
    let r = x;
    while (this.parent[r] !== r) r = this.parent[r];
    let c = x;
    while (c !== r) {
      const s = this.parent[c];
      this.parent[c] = r;
      c = s;
    }
    return r;
  }

  union(a, b) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return;
    if (this.rank[ra] < this.rank[rb]) {
      this.parent[ra] = rb;
    } else if (this.rank[ra] > this.rank[rb]) {
      this.parent[rb] = ra;
    } else {
      this.parent[rb] = ra;
      this.rank[ra]++;
    }
  }
}

export function pointSurSegment(p, a, b) {
  const minX = Math.min(a.x, b.x) - EPSILON;
  const maxX = Math.max(a.x, b.x) + EPSILON;
  const minY = Math.min(a.y, b.y) - EPSILON;
  const maxY = Math.max(a.y, b.y) + EPSILON;
  if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) return false;

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) <= EPSILON && Math.abs(dy) <= EPSILON) {
    return Math.abs(p.x - a.x) <= EPSILON && Math.abs(p.y - a.y) <= EPSILON;
  }
  const cross = (p.x - a.x) * dy - (p.y - a.y) * dx;
  return Math.abs(cross) / Math.hypot(dx, dy) <= EPSILON;
}

export function cleBroche(composantId, broche) {
  return `${composantId}:${broche}`;
}

function clePoint(p) {
  return `${p.x + 0},${p.y + 0}`;
}

function extraireTensionDc(valeur) {
  if (!valeur) return null;
  const m = /^([+-]?[0-9]+(?:[.,][0-9]+)?)\s*v?$/i.exec(valeur.trim());
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/**
 * Extrait la netlist locale (identique à netlist.ts) + jonctions en T + estimation DC.
 */
export function analyserCircuitLocal(schema, etatsInterrupteurs = new Map()) {
  const sommets = [];
  const sommetsBroches = [];
  const segmentsFils = [];
  const indicesParFil = [];

  for (const comp of schema.composants) {
    for (const b of obtenirBrochesAbsolues(comp)) {
      const index = sommets.length;
      const sommet = {
        kind: "broche",
        index,
        pos: b.position,
        connexion: {
          composantId: comp.id,
          typeComposant: comp.type,
          broche: b.nom,
        },
      };
      sommets.push(sommet);
      sommetsBroches.push(sommet);
    }
  }

  for (const fil of schema.fils) {
    const indices = [];
    for (const pt of fil.points) {
      const index = sommets.length;
      sommets.push({ kind: "fil", index, pos: pt, filId: fil.id });
      indices.push(index);
    }
    indicesParFil.push({ filId: fil.id, indices });

    for (let i = 0; i < fil.points.length - 1; i++) {
      segmentsFils.push({
        filId: fil.id,
        a: fil.points[i],
        b: fil.points[i + 1],
        indexA: indices[i],
      });
    }
  }

  const uf = new UnionFind(sommets.length);

  for (const { indices } of indicesParFil) {
    for (let i = 0; i < indices.length - 1; i++) {
      uf.union(indices[i], indices[i + 1]);
    }
  }

  const parCoord = new Map();
  for (const s of sommets) {
    const k = clePoint(s.pos);
    const ex = parCoord.get(k);
    if (ex !== undefined) {
      uf.union(ex, s.index);
    } else {
      parCoord.set(k, s.index);
    }
  }

  // Vraies jonctions fil-sur-fil en T (jamais sur un simple croisement +)
  for (const seg of segmentsFils) {
    for (const s of sommets) {
      if (s.kind === "fil" && s.filId === seg.filId) continue;
      if (pointSurSegment(s.pos, seg.a, seg.b)) {
        uf.union(seg.indexA, s.index);
      }
    }
  }

  // Points de jonction visuelle : uniquement là où le degré visuel (broches + demi-segments) >= 3
  const candidatsPoints = new Map();
  for (const s of sommets) {
    const k = clePoint(s.pos);
    if (!candidatsPoints.has(k)) {
      candidatsPoints.set(k, { x: s.pos.x, y: s.pos.y });
    }
  }

  const jonctions = [];
  for (const pt of candidatsPoints.values()) {
    let degre = 0;
    for (const sb of sommetsBroches) {
      if (Math.abs(sb.pos.x - pt.x) <= EPSILON && Math.abs(sb.pos.y - pt.y) <= EPSILON) {
        degre += 1;
      }
    }
    for (const seg of segmentsFils) {
      if (Math.abs(seg.a.x - seg.b.x) <= EPSILON && Math.abs(seg.a.y - seg.b.y) <= EPSILON) {
        continue;
      }
      const estA = Math.abs(pt.x - seg.a.x) <= EPSILON && Math.abs(pt.y - seg.a.y) <= EPSILON;
      const estB = Math.abs(pt.x - seg.b.x) <= EPSILON && Math.abs(pt.y - seg.b.y) <= EPSILON;
      if (estA || estB) {
        degre += 1;
      } else if (pointSurSegment(pt, seg.a, seg.b)) {
        degre += 2;
      }
    }
    if (degre >= 3) {
      jonctions.push(pt);
    }
  }

  // Taille de chaque composante Union-Find pour distinguer les broches connectées des broches libres
  const tailleRacine = new Map();
  for (let i = 0; i < sommets.length; i++) {
    const r = uf.find(i);
    tailleRacine.set(r, (tailleRacine.get(r) ?? 0) + 1);
  }
  const brochesConnectees = new Set();
  for (const sb of sommetsBroches) {
    if ((tailleRacine.get(uf.find(sb.index)) ?? 0) >= 2) {
      brochesConnectees.add(cleBroche(sb.connexion.composantId, sb.connexion.broche));
    }
  }

  // Regrouper les racines en nœuds canoniques
  const groupesBroches = new Map();
  for (const sb of sommetsBroches) {
    const r = uf.find(sb.index);
    if (!groupesBroches.has(r)) groupesBroches.set(r, []);
    groupesBroches.get(r).push(sb.connexion);
  }

  const racinesOrd = Array.from(
    new Set([
      ...Array.from(groupesBroches.keys()),
      ...indicesParFil.filter((f) => f.indices.length > 0).map((f) => uf.find(f.indices[0])),
    ]),
  );

  const racineVersNoeud = new Map();
  const noeuds = [];
  let compteur = 1;
  for (const r of racinesOrd) {
    const id = `N${compteur++}`;
    racineVersNoeud.set(r, id);
    noeuds.push({
      id,
      connexions: groupesBroches.get(r) ?? [],
      filIds: [],
    });
  }

  const noeudsParId = new Map(noeuds.map((n) => [n.id, n]));
  const brocheVersNoeud = {};
  for (const sb of sommetsBroches) {
    const nodeId = racineVersNoeud.get(uf.find(sb.index));
    brocheVersNoeud[cleBroche(sb.connexion.composantId, sb.connexion.broche)] = nodeId;
  }

  const filVersNoeud = {};
  for (const { filId, indices } of indicesParFil) {
    if (indices.length === 0) continue;
    const nodeId = racineVersNoeud.get(uf.find(indices[0]));
    filVersNoeud[filId] = nodeId;
    noeudsParId.get(nodeId)?.filIds.push(filId);
  }

  // Propagation basique pour l'aperçu pédagogique DC
  // Si des interrupteurs sont fermés, on fusionne leurs deux nœuds pour l'estimation DC uniquement
  const ufSim = new UnionFind(noeuds.length);
  const idxNoeud = new Map(noeuds.map((n, i) => [n.id, i]));
  for (const comp of schema.composants) {
    if (comp.type === "switch" && etatsInterrupteurs.get(comp.id)) {
      const n1 = brocheVersNoeud[cleBroche(comp.id, "1")];
      const n2 = brocheVersNoeud[cleBroche(comp.id, "2")];
      if (n1 && n2) ufSim.union(idxNoeud.get(n1), idxNoeud.get(n2));
    }
  }

  const gndNodes = new Set();
  for (const comp of schema.composants) {
    if (comp.type === "gnd") {
      const n = brocheVersNoeud[cleBroche(comp.id, "gnd")];
      if (n) gndNodes.add(ufSim.find(idxNoeud.get(n)));
    }
  }

  const potentiels = new Map();
  for (const n of noeuds) {
    const r = ufSim.find(idxNoeud.get(n.id));
    if (gndNodes.has(r)) {
      potentiels.set(n.id, "0 V (Masse)");
    }
  }

  let courtCircuitSource = false;
  for (const comp of schema.composants) {
    if (comp.type === "source_dc" || comp.type === "source_ac") {
      const p1 = comp.type === "source_dc" ? "+" : "1";
      const p2 = comp.type === "source_dc" ? "-" : "2";
      const n1 = brocheVersNoeud[cleBroche(comp.id, p1)];
      const n2 = brocheVersNoeud[cleBroche(comp.id, p2)];
      if (n1 && n2 && ufSim.find(idxNoeud.get(n1)) === ufSim.find(idxNoeud.get(n2))) {
        courtCircuitSource = true;
      } else if (comp.type === "source_dc" && n1 && n2) {
        const tension = extraireTensionDc(comp.valeur);
        const rPlus = ufSim.find(idxNoeud.get(n1));
        const rMoins = ufSim.find(idxNoeud.get(n2));
        for (const n of noeuds) {
          const r = ufSim.find(idxNoeud.get(n.id));
          if (r === rPlus) {
            potentiels.set(n.id, tension !== null ? `+${tension} V (Vcc)` : "Vcc (+)");
          } else if (r === rMoins && !gndNodes.has(r)) {
            potentiels.set(n.id, "Référence (-)");
          }
        }
      }
    }
  }

  const ledsAllumees = new Set();
  if (!courtCircuitSource) {
    for (const comp of schema.composants) {
      if (comp.type !== "led") continue;
      const nA = brocheVersNoeud[cleBroche(comp.id, "A")];
      const nK = brocheVersNoeud[cleBroche(comp.id, "K")];
      if (!nA || !nK) continue;
      const potA = potentiels.get(nA) ?? "";
      const potK = potentiels.get(nK) ?? "";
      if (potA.includes("Vcc") && (potK.includes("0 V") || potK.includes("Référence"))) {
        ledsAllumees.add(comp.id);
      }
    }
  }

  const brochesFlottantes = [];
  for (const n of noeuds) {
    if (n.connexions.length === 1) {
      brochesFlottantes.push(n.connexions[0]);
    }
  }

  return {
    noeuds,
    noeudsParId,
    brocheVersNoeud,
    filVersNoeud,
    brochesConnectees,
    jonctions,
    potentiels,
    courtCircuitSource,
    ledsAllumees,
    brochesFlottantes,
  };
}
