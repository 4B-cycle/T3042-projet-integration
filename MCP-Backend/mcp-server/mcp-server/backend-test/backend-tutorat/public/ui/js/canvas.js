import {
  CATALOGUE_COMPOSANTS,
  GRID_SIZE,
  calculerPlacementTextes,
  creerElementSvgSymbole,
  obtenirBrochesAbsolues,
  svgEl,
} from "./components.js";
import { analyserCircuitLocal, cleBroche } from "./simulator.js";

export class AtelierCanvas {
  constructor(svg, callbacks = {}) {
    this.svg = svg;
    this.viewport = svg.querySelector("#viewport");
    this.coucheSurbrillance = svg.querySelector("#couche-surbrillance");
    this.coucheFils = svg.querySelector("#couche-fils");
    this.coucheJonctions = svg.querySelector("#couche-jonctions");
    this.coucheComposants = svg.querySelector("#couche-composants");
    this.coucheApercu = svg.querySelector("#couche-apercu");

    this.callbacks = callbacks;
    this.schema = { composants: [], fils: [] };
    this.analyse = analyserCircuitLocal(this.schema);
    this.etatsInterrupteurs = new Map();

    this.outil = "select"; // "select" | "fil" | "sonde"
    this.typeAPlacer = null;
    this.rotationPlacement = 0;

    this.selection = null; // { kind: "composant" | "fil", id: string }
    this.noeudSondeId = null;
    this.diagHighlightIds = new Set();
    this.idsVerrouilles = new Set();

    this.pointsFilEnCours = [];
    this.curseurGrille = { x: 0, y: 0 };

    this.zoom = 1;
    this.panX = 120;
    this.panY = 80;

    this.dragEtat = null;
    this._lierEvenements();
    this._appliquerViewport();
  }

  setSchema(schema, analyser = true) {
    this.schema = schema;
    if (analyser) {
      this.analyse = analyserCircuitLocal(this.schema, this.etatsInterrupteurs);
    }
    this.render();
    this.callbacks.onAnalyseChange?.(this.analyse);
  }

  setOutil(outil) {
    this.outil = outil;
    if (outil !== "fil") {
      this.pointsFilEnCours = [];
    }
    this.typeAPlacer = null;
    this.svg.classList.remove("outil-fil", "outil-placer", "outil-sonde");
    if (outil === "fil") this.svg.classList.add("outil-fil");
    this.renderApercu();
  }

  setTypeAPlacer(type) {
    this.typeAPlacer = type;
    this.pointsFilEnCours = [];
    if (type) {
      this.outil = "placer";
      this.svg.classList.remove("outil-fil", "outil-sonde");
      this.svg.classList.add("outil-placer");
    } else {
      this.setOutil("select");
    }
    this.renderApercu();
  }

  setSelection(selection) {
    this.selection = selection;
    this.render();
    this.callbacks.onSelectionChange?.(selection);
  }

  setDiagnosticsHighlight(ids = []) {
    this.diagHighlightIds = new Set(ids);
    this.render();
  }

  setIdsVerrouilles(ids = []) {
    this.idsVerrouilles = new Set(ids);
    this.render();
  }

  setNoeudSonde(nodeId) {
    this.noeudSondeId = nodeId;
    this.render();
  }

  zoomer(facteur, centreClientX = null, centreClientY = null) {
    const nouveauZoom = Math.min(2.5, Math.max(0.4, Number((this.zoom * facteur).toFixed(2))));
    if (nouveauZoom === this.zoom) return;

    if (centreClientX !== null && centreClientY !== null) {
      const rect = this.svg.getBoundingClientRect();
      const sx = centreClientX - rect.left;
      const sy = centreClientY - rect.top;
      const wx = (sx - this.panX) / this.zoom;
      const wy = (sy - this.panY) / this.zoom;
      this.panX = sx - wx * nouveauZoom;
      this.panY = sy - wy * nouveauZoom;
    }

    this.zoom = nouveauZoom;
    this._appliquerViewport();
    this.callbacks.onZoomChange?.(this.zoom);
  }

  centrerVue() {
    const rect = this.svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    if (this.schema.composants.length === 0 && this.schema.fils.length === 0) {
      this.zoom = 1.4;
      this.panX = Math.round(rect.width / 2 - 4 * GRID_SIZE * this.zoom);
      this.panY = Math.round(rect.height / 2 - 3 * GRID_SIZE * this.zoom);
      this._appliquerViewport();
      this.callbacks.onZoomChange?.(this.zoom);
      return;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const c of this.schema.composants) {
      minX = Math.min(minX, c.x - 1.8);
      maxX = Math.max(maxX, c.x + 1.8);
      minY = Math.min(minY, c.y - 1.8);
      maxY = Math.max(maxY, c.y + 1.8);
    }
    for (const f of this.schema.fils) {
      for (const p of f.points) {
        minX = Math.min(minX, p.x - 0.8);
        maxX = Math.max(maxX, p.x + 0.8);
        minY = Math.min(minY, p.y - 0.8);
        maxY = Math.max(maxY, p.y + 0.8);
      }
    }

    const bboxW = Math.max(GRID_SIZE * 4, (maxX - minX) * GRID_SIZE);
    const bboxH = Math.max(GRID_SIZE * 4, (maxY - minY) * GRID_SIZE);
    const zoomBrut = Math.min((rect.width - 100) / bboxW, (rect.height - 100) / bboxH);
    const zoomMin = rect.width < 700 ? 0.7 : 1.0;
    this.zoom = Number(Math.min(2.2, Math.max(zoomMin, zoomBrut)).toFixed(2));

    const cx = ((minX + maxX) / 2) * GRID_SIZE;
    const cy = ((minY + maxY) / 2) * GRID_SIZE;
    this.panX = Math.round(rect.width / 2 - cx * this.zoom);
    this.panY = Math.round(rect.height / 2 - cy * this.zoom);
    this._appliquerViewport();
    this.callbacks.onZoomChange?.(this.zoom);
  }

  _appliquerViewport() {
    this.viewport.setAttribute("transform", `translate(${this.panX}, ${this.panY}) scale(${this.zoom})`);
  }

  _clientVersGrille(clientX, clientY) {
    const rect = this.svg.getBoundingClientRect();
    const wx = (clientX - rect.left - this.panX) / this.zoom;
    const wy = (clientY - rect.top - this.panY) / this.zoom;
    return {
      x: Math.round(wx / GRID_SIZE) + 0,
      y: Math.round(wy / GRID_SIZE) + 0,
    };
  }

  _lierEvenements() {
    this.svg.addEventListener("wheel", (e) => {
      e.preventDefault();
      const facteur = e.deltaY < 0 ? 1.12 : 0.89;
      this.zoomer(facteur, e.clientX, e.clientY);
    }, { passive: false });

    this.svg.addEventListener("pointerdown", (e) => this._onPointerDown(e));
    window.addEventListener("pointermove", (e) => this._onPointerMove(e));
    window.addEventListener("pointerup", (e) => this._onPointerUp(e));
    this.svg.addEventListener("dblclick", () => {
      if (this.outil === "fil" && this.pointsFilEnCours.length >= 2) {
        this._terminerFil();
      }
    });
  }

  _onPointerDown(e) {
    const pt = this._clientVersGrille(e.clientX, e.clientY);
    this.curseurGrille = pt;
    this.callbacks.onCursorMove?.(pt);

    // Pan au clic milieu
    if (e.button === 1) {
      e.preventDefault();
      this.dragEtat = {
        kind: "pan",
        startClientX: e.clientX,
        startClientY: e.clientY,
        origPanX: this.panX,
        origPanY: this.panY,
      };
      return;
    }
    if (e.button !== 0) return;

    if (this.typeAPlacer) {
      this.callbacks.onPlaceComponent?.(this.typeAPlacer, pt.x, pt.y, this.rotationPlacement);
      return;
    }

    if (this.outil === "fil") {
      this._ajouterPointFil(pt);
      return;
    }

    const cibleBroche = e.target.closest?.("[data-broche-cle]");
    const cibleComp = e.target.closest?.("[data-composant-id]");
    const cibleFil = e.target.closest?.("[data-fil-id]");

    if (this.outil === "sonde") {
      if (cibleBroche) {
        const cle = cibleBroche.getAttribute("data-broche-cle");
        const nodeId = this.analyse.brocheVersNoeud[cle];
        if (nodeId) {
          this.setNoeudSonde(nodeId);
          this.callbacks.onProbeNode?.(nodeId);
        }
        return;
      }
      if (cibleFil) {
        const filId = cibleFil.getAttribute("data-fil-id");
        const nodeId = this.analyse.filVersNoeud[filId];
        if (nodeId) {
          this.setNoeudSonde(nodeId);
          this.callbacks.onProbeNode?.(nodeId);
        }
        return;
      }
      if (cibleComp) {
        const compId = cibleComp.getAttribute("data-composant-id");
        const comp = this.schema.composants.find((c) => c.id === compId);
        if (comp?.type === "switch") {
          this.etatsInterrupteurs.set(comp.id, !this.etatsInterrupteurs.get(comp.id));
          this.analyse = analyserCircuitLocal(this.schema, this.etatsInterrupteurs);
          this.render();
          this.callbacks.onAnalyseChange?.(this.analyse);
        }
      }
      return;
    }

    // Mode sélection
    if (cibleComp) {
      const compId = cibleComp.getAttribute("data-composant-id");
      const comp = this.schema.composants.find((c) => c.id === compId);
      if (!comp) return;
      this.setSelection({ kind: "composant", id: compId });
      this.dragEtat = {
        kind: "composant",
        id: compId,
        origX: comp.x,
        origY: comp.y,
        offsetX: pt.x - comp.x,
        offsetY: pt.y - comp.y,
        aBouge: false,
      };
      return;
    }

    if (cibleFil) {
      const filId = cibleFil.getAttribute("data-fil-id");
      this.setSelection({ kind: "fil", id: filId });
      return;
    }

    // Clic sur le fond : désélection + pan
    this.setSelection(null);
    this.dragEtat = {
      kind: "pan",
      startClientX: e.clientX,
      startClientY: e.clientY,
      origPanX: this.panX,
      origPanY: this.panY,
    };
  }

  _onPointerMove(e) {
    const pt = this._clientVersGrille(e.clientX, e.clientY);
    if (pt.x !== this.curseurGrille.x || pt.y !== this.curseurGrille.y) {
      this.curseurGrille = pt;
      this.callbacks.onCursorMove?.(pt);
    }

    if (this.dragEtat?.kind === "pan") {
      this.panX = this.dragEtat.origPanX + (e.clientX - this.dragEtat.startClientX);
      this.panY = this.dragEtat.origPanY + (e.clientY - this.dragEtat.startClientY);
      this._appliquerViewport();
      return;
    }

    if (this.dragEtat?.kind === "composant") {
      const nx = pt.x - this.dragEtat.offsetX;
      const ny = pt.y - this.dragEtat.offsetY;
      const comp = this.schema.composants.find((c) => c.id === this.dragEtat.id);
      if (comp && (comp.x !== nx || comp.y !== ny)) {
        if (!this.dragEtat.aBouge) {
          this.callbacks.onBeforeDragMutate?.();
          this.dragEtat.aBouge = true;
        }
        comp.x = nx;
        comp.y = ny;
        this.analyse = analyserCircuitLocal(this.schema, this.etatsInterrupteurs);
        this.render();
        this.callbacks.onAnalyseChange?.(this.analyse);
      }
      return;
    }

    if (this.typeAPlacer || (this.outil === "fil" && this.pointsFilEnCours.length > 0)) {
      this.renderApercu();
    }
  }

  _onPointerUp() {
    if (this.dragEtat?.kind === "composant" && this.dragEtat.aBouge) {
      this.callbacks.onAfterMutate?.();
    }
    this.dragEtat = null;
  }

  _ajouterPointFil(pt) {
    const pts = this.pointsFilEnCours;
    if (pts.length === 0) {
      this.pointsFilEnCours = [pt];
      this.renderApercu();
      return;
    }

    const dernier = pts[pts.length - 1];
    if (dernier.x === pt.x && dernier.y === pt.y) {
      if (pts.length >= 2) this._terminerFil();
      return;
    }

    // Routage orthogonal automatique (L horizontal puis vertical)
    if (dernier.x !== pt.x && dernier.y !== pt.y) {
      pts.push({ x: pt.x, y: dernier.y });
    }
    pts.push(pt);

    // Si on termine exactement sur une broche ou un autre fil existant, finaliser directement
    if (this._estSurBrocheOuFil(pt)) {
      this._terminerFil();
    } else {
      this.renderApercu();
    }
  }

  _estSurBrocheOuFil(pt) {
    for (const c of this.schema.composants) {
      for (const b of obtenirBrochesAbsolues(c)) {
        if (b.position.x === pt.x && b.position.y === pt.y) return true;
      }
    }
    for (const f of this.schema.fils) {
      for (const p of f.points) {
        if (p.x === pt.x && p.y === pt.y) return true;
      }
    }
    return false;
  }

  _terminerFil() {
    const nettoyes = [];
    for (const p of this.pointsFilEnCours) {
      const prev = nettoyes[nettoyes.length - 1];
      if (!prev || prev.x !== p.x || prev.y !== p.y) {
        nettoyes.push({ x: p.x, y: p.y });
      }
    }
    this.pointsFilEnCours = [];
    this.renderApercu();

    if (nettoyes.length >= 2) {
      this.callbacks.onAddWire?.(nettoyes);
    }
  }

  annulerActionEnCours() {
    if (this.pointsFilEnCours.length > 0) {
      this.pointsFilEnCours = [];
      this.renderApercu();
      return true;
    }
    if (this.typeAPlacer) {
      this.setTypeAPlacer(null);
      return true;
    }
    return false;
  }

  pivoterApercuOuSelection() {
    if (this.typeAPlacer) {
      this.rotationPlacement = (this.rotationPlacement + 90) % 360;
      this.renderApercu();
      return true;
    }
    return false;
  }

  render() {
    this.coucheSurbrillance.replaceChildren();
    this.coucheFils.replaceChildren();
    this.coucheJonctions.replaceChildren();
    this.coucheComposants.replaceChildren();

    // 1. Fils
    for (const fil of this.schema.fils) {
      const estSel = this.selection?.kind === "fil" && this.selection.id === fil.id;
      const estSonde =
        this.noeudSondeId !== null && this.analyse.filVersNoeud[fil.id] === this.noeudSondeId;

      const g = svgEl("g", {
        class: `fil-groupe${estSel ? " selectionne" : ""}${estSonde ? " surbrillance-sonde" : ""}`,
        "data-fil-id": fil.id,
      });
      const pointsStr = fil.points.map((p) => `${p.x * GRID_SIZE},${p.y * GRID_SIZE}`).join(" ");
      g.appendChild(svgEl("polyline", { points: pointsStr, class: "fil-hitbox" }));
      g.appendChild(svgEl("polyline", { points: pointsStr, class: "fil-ligne" }));
      this.coucheFils.appendChild(g);
    }

    // 2. Jonctions en T (uniquement aux vraies jonctions, pas aux croisements +)
    for (const j of this.analyse.jonctions) {
      this.coucheJonctions.appendChild(
        svgEl("circle", {
          cx: j.x * GRID_SIZE,
          cy: j.y * GRID_SIZE,
          r: 3.5,
          class: "jonction-point",
        }),
      );
    }

    // 3. Composants
    for (const comp of this.schema.composants) {
      const estSel = this.selection?.kind === "composant" && this.selection.id === comp.id;
      const estDiag = this.diagHighlightIds.has(comp.id);

      const g = svgEl("g", {
        class: "composant-groupe",
        "data-composant-id": comp.id,
        transform: `translate(${comp.x * GRID_SIZE}, ${comp.y * GRID_SIZE})`,
      });

      if (estDiag) {
        g.appendChild(
          svgEl("rect", {
            x: -36,
            y: -36,
            width: 72,
            height: 72,
            rx: 8,
            class: "composant-cadre-diag",
          }),
        );
      } else if (estSel) {
        g.appendChild(
          svgEl("rect", {
            x: -36,
            y: -36,
            width: 72,
            height: 72,
            rx: 8,
            class: "composant-cadre-selection",
          }),
        );
      }

      const gRot = svgEl("g", { transform: `rotate(${comp.rotation})` });
      gRot.appendChild(
        svgEl("rect", {
          x: -32,
          y: -32,
          width: 64,
          height: 64,
          class: "composant-hitbox",
        }),
      );
      gRot.appendChild(
        creerElementSvgSymbole(comp.type, {
          ferme: Boolean(this.etatsInterrupteurs.get(comp.id)),
          ledAllumee: this.analyse.ledsAllumees.has(comp.id),
        }),
      );
      g.appendChild(gRot);

      // Broches aux coordonnées absolues exactes
      for (const b of obtenirBrochesAbsolues(comp)) {
        const lx = (b.position.x - comp.x) * GRID_SIZE;
        const ly = (b.position.y - comp.y) * GRID_SIZE;
        const cle = cleBroche(comp.id, b.nom);
        const estConnectee = this.analyse.brochesConnectees.has(cle);
        const estSonde =
          this.noeudSondeId !== null && this.analyse.brocheVersNoeud[cle] === this.noeudSondeId;

        g.appendChild(
          svgEl("circle", {
            cx: lx,
            cy: ly,
            r: 3.5,
            class: `broche-cercle ${estConnectee ? "connectee" : "libre"}${estSonde ? " surbrillance-sonde" : ""}`,
            "data-broche-cle": cle,
          }),
        );

        if (
          comp.type === "transistor_npn" ||
          comp.type === "transistor_pnp" ||
          comp.type === "diode" ||
          comp.type === "led" ||
          comp.type === "source_dc"
        ) {
          const txt = svgEl("text", {
            x: lx + 6,
            y: ly - 5,
            class: "pin-label",
          });
          txt.textContent = b.nom;
          g.appendChild(txt);
        }
      }

      // Label et valeur placés intelligemment (toujours droits, sans chevauchement)
      const placement = calculerPlacementTextes(comp);
      const etiquette = comp.label || comp.id;
      const lbl = svgEl("text", {
        x: placement.label.x,
        y: placement.label.y,
        "text-anchor": placement.label.anchor,
        class: "label-composant",
      });
      lbl.textContent = etiquette;
      g.appendChild(lbl);

      if (comp.valeur) {
        const val = svgEl("text", {
          x: placement.valeur.x,
          y: placement.valeur.y,
          "text-anchor": placement.valeur.anchor,
          class: "valeur-composant",
        });
        val.textContent = comp.valeur;
        g.appendChild(val);
      }

      if (this.idsVerrouilles.has(comp.id)) {
        g.appendChild(
          svgEl("circle", {
            cx: 26,
            cy: -26,
            r: 3.2,
            class: "indicateur-verrou",
          }),
        );
      }

      this.coucheComposants.appendChild(g);
    }

    this.renderApercu();
  }

  renderApercu() {
    this.coucheApercu.replaceChildren();

    if (this.typeAPlacer) {
      const g = svgEl("g", {
        class: "fantome-composant",
        transform: `translate(${this.curseurGrille.x * GRID_SIZE}, ${this.curseurGrille.y * GRID_SIZE}) rotate(${this.rotationPlacement})`,
      });
      g.appendChild(creerElementSvgSymbole(this.typeAPlacer));
      this.coucheApercu.appendChild(g);
      return;
    }

    if (this.outil === "fil" && this.pointsFilEnCours.length > 0) {
      const pts = [...this.pointsFilEnCours];
      const dernier = pts[pts.length - 1];
      if (dernier.x !== this.curseurGrille.x || dernier.y !== this.curseurGrille.y) {
        if (dernier.x !== this.curseurGrille.x && dernier.y !== this.curseurGrille.y) {
          pts.push({ x: this.curseurGrille.x, y: dernier.y });
        }
        pts.push(this.curseurGrille);
      }
      const pointsStr = pts.map((p) => `${p.x * GRID_SIZE},${p.y * GRID_SIZE}`).join(" ");
      this.coucheApercu.appendChild(svgEl("polyline", { points: pointsStr, class: "apercu-fil" }));
    }
  }
}
