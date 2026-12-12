export const GRID_SIZE = 32;
const SVG_NS = "http://www.w3.org/2000/svg";

export const TYPES_COMPOSANTS_MVP = [
  "source_dc",
  "source_ac",
  "gnd",
  "resistor",
  "capacitor",
  "diode",
  "probe",
];

export const TYPES_COMPOSANTS = [
  "source_dc",
  "source_ac",
  "gnd",
  "resistor",
  "capacitor",
  "inductor",
  "diode",
  "led",
  "transistor_npn",
  "transistor_pnp",
  "switch",
  "probe",
];

export const CATALOGUE_COMPOSANTS = {
  source_dc: {
    type: "source_dc",
    libelle: "Source DC",
    prefixe: "V",
    valeurDefaut: "5V",
    broches: [
      { nom: "+", dx: 0, dy: -1 },
      { nom: "-", dx: 0, dy: 1 },
    ],
  },
  source_ac: {
    type: "source_ac",
    libelle: "Source AC",
    prefixe: "Vac",
    valeurDefaut: "5V",
    broches: [
      { nom: "1", dx: 0, dy: -1 },
      { nom: "2", dx: 0, dy: 1 },
    ],
  },
  gnd: {
    type: "gnd",
    libelle: "Masse (GND)",
    prefixe: "GND",
    valeurDefaut: "",
    broches: [{ nom: "gnd", dx: 0, dy: 0 }],
  },
  resistor: {
    type: "resistor",
    libelle: "Résistance",
    prefixe: "R",
    valeurDefaut: "10k",
    broches: [
      { nom: "1", dx: -1, dy: 0 },
      { nom: "2", dx: 1, dy: 0 },
    ],
  },
  capacitor: {
    type: "capacitor",
    libelle: "Condensateur",
    prefixe: "C",
    valeurDefaut: "100nF",
    broches: [
      { nom: "1", dx: -1, dy: 0 },
      { nom: "2", dx: 1, dy: 0 },
    ],
  },
  inductor: {
    type: "inductor",
    libelle: "Inductance",
    prefixe: "L",
    valeurDefaut: "10mH",
    broches: [
      { nom: "1", dx: -1, dy: 0 },
      { nom: "2", dx: 1, dy: 0 },
    ],
  },
  diode: {
    type: "diode",
    libelle: "Diode",
    prefixe: "D",
    valeurDefaut: "1N4148",
    broches: [
      { nom: "A", dx: -1, dy: 0 },
      { nom: "K", dx: 1, dy: 0 },
    ],
  },
  led: {
    type: "led",
    libelle: "LED",
    prefixe: "LED",
    valeurDefaut: "2V",
    broches: [
      { nom: "A", dx: -1, dy: 0 },
      { nom: "K", dx: 1, dy: 0 },
    ],
  },
  transistor_npn: {
    type: "transistor_npn",
    libelle: "Transistor NPN",
    prefixe: "Q",
    valeurDefaut: "2N2222",
    broches: [
      { nom: "B", dx: -1, dy: 0 },
      { nom: "C", dx: 1, dy: -1 },
      { nom: "E", dx: 1, dy: 1 },
    ],
  },
  transistor_pnp: {
    type: "transistor_pnp",
    libelle: "Transistor PNP",
    prefixe: "Q",
    valeurDefaut: "2N2907",
    broches: [
      { nom: "B", dx: -1, dy: 0 },
      { nom: "C", dx: 1, dy: -1 },
      { nom: "E", dx: 1, dy: 1 },
    ],
  },
  switch: {
    type: "switch",
    libelle: "Interrupteur",
    prefixe: "SW",
    valeurDefaut: "",
    broches: [
      { nom: "1", dx: -1, dy: 0 },
      { nom: "2", dx: 1, dy: 0 },
    ],
  },
  probe: {
    type: "probe",
    libelle: "Sortie (Vout)",
    prefixe: "Vout",
    valeurDefaut: "",
    broches: [{ nom: "in", dx: 0, dy: 0 }],
  },
};

export function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

export function calculerPositionBroche(composant, broche) {
  let rx = broche.dx;
  let ry = broche.dy;
  if (composant.rotation === 90) {
    rx = -broche.dy;
    ry = broche.dx;
  } else if (composant.rotation === 180) {
    rx = -broche.dx;
    ry = -broche.dy;
  } else if (composant.rotation === 270) {
    rx = broche.dy;
    ry = -broche.dx;
  }
  return {
    x: composant.x + rx + 0,
    y: composant.y + ry + 0,
  };
}

export function obtenirBrochesAbsolues(composant) {
  const modele = CATALOGUE_COMPOSANTS[composant.type];
  if (!modele) return [];
  return modele.broches.map((b) => ({
    nom: b.nom,
    position: calculerPositionBroche(composant, b),
  }));
}

export function genererIdComposant(type, existants) {
  const prefixe = CATALOGUE_COMPOSANTS[type]?.prefixe ?? "X";
  const ids = new Set(existants.map((c) => c.id));
  let i = 1;
  while (ids.has(`${prefixe}${i}`)) i++;
  return `${prefixe}${i}`;
}

export function creerElementSvgSymbole(type, options = {}) {
  const g = svgEl("g");
  const trait = (d, extra = {}) =>
    g.appendChild(svgEl("path", { d, class: "symbole-trait", ...extra }));

  switch (type) {
    case "resistor": {
      trait("M -32 0 L -16 0 M 16 0 L 32 0");
      g.appendChild(
        svgEl("rect", {
          x: -16,
          y: -7,
          width: 32,
          height: 14,
          fill: "#ffffff",
          class: "symbole-trait",
        }),
      );
      break;
    }
    case "capacitor": {
      trait("M -32 0 L -4 0 M 4 0 L 32 0");
      trait("M -4 -13 L -4 13 M 4 -13 L 4 13");
      break;
    }
    case "inductor": {
      trait(
        "M -32 0 L -18 0 A 4.5 6 0 0 1 -9 0 A 4.5 6 0 0 1 0 0 A 4.5 6 0 0 1 9 0 A 4.5 6 0 0 1 18 0 L 32 0",
      );
      break;
    }
    case "diode": {
      trait("M -32 0 L -10 0 M 10 0 L 32 0");
      g.appendChild(
        svgEl("polygon", {
          points: "-10,-10 10,0 -10,10",
          class: "symbole-rempli",
        }),
      );
      trait("M 10 -11 L 10 11");
      break;
    }
    case "led": {
      trait("M -32 0 L -10 0 M 10 0 L 32 0");
      g.appendChild(
        svgEl("polygon", {
          points: "-10,-10 10,0 -10,10",
          class: options.ledAllumee ? "led-allumee" : "symbole-rempli",
        }),
      );
      trait("M 10 -11 L 10 11");
      trait("M 2 -14 L 10 -22 M 10 -22 L 5 -22 M 10 -22 L 10 -17", {
        "stroke-width": 1.6,
      });
      trait("M 9 -10 L 17 -18 M 17 -18 L 12 -18 M 17 -18 L 17 -13", {
        "stroke-width": 1.6,
      });
      break;
    }
    case "source_dc": {
      trait("M 0 -32 L 0 -16 M 0 16 L 0 32");
      g.appendChild(
        svgEl("circle", {
          cx: 0,
          cy: 0,
          r: 16,
          fill: "#ffffff",
          class: "symbole-trait",
        }),
      );
      trait("M -5 -7 L 5 -7 M 0 -12 L 0 -2");
      trait("M -5 7 L 5 7");
      break;
    }
    case "source_ac": {
      trait("M 0 -32 L 0 -16 M 0 16 L 0 32");
      g.appendChild(
        svgEl("circle", {
          cx: 0,
          cy: 0,
          r: 16,
          fill: "#ffffff",
          class: "symbole-trait",
        }),
      );
      trait("M -9 0 Q -4.5 -8 0 0 T 9 0");
      break;
    }
    case "gnd": {
      trait("M 0 0 L 0 12");
      trait("M -12 12 L 12 12 M -8 17 L 8 17 M -4 22 L 4 22");
      break;
    }
    case "probe": {
      g.appendChild(
        svgEl("circle", {
          cx: 0,
          cy: 0,
          r: 9,
          fill: "#cffafe",
          stroke: "#0891b2",
          "stroke-width": 2,
        }),
      );
      trait("M 0 -4 L 0 4 M -4 0 L 4 0", { stroke: "#0891b2" });
      break;
    }
    case "switch": {
      trait("M -32 0 L -12 0 M 12 0 L 32 0");
      g.appendChild(svgEl("circle", { cx: -12, cy: 0, r: 2.5, class: "symbole-rempli" }));
      g.appendChild(svgEl("circle", { cx: 12, cy: 0, r: 2.5, class: "symbole-rempli" }));
      if (options.ferme) {
        trait("M -12 0 L 12 0");
      } else {
        trait("M -12 0 L 10 -12");
      }
      break;
    }
    case "transistor_npn":
    case "transistor_pnp": {
      g.appendChild(
        svgEl("circle", {
          cx: 2,
          cy: 0,
          r: 18,
          fill: "#ffffff",
          class: "symbole-trait",
        }),
      );
      trait("M -32 0 L -4 0");
      trait("M -4 -10 L -4 10");
      trait("M -4 -5 L 12 -16 L 12 -32 L 32 -32");
      trait("M -4 5 L 12 16 L 12 32 L 32 32");
      if (type === "transistor_npn") {
        g.appendChild(
          svgEl("polygon", {
            points: "12,16 4,14 8,8",
            class: "symbole-rempli",
          }),
        );
      } else {
        g.appendChild(
          svgEl("polygon", {
            points: "-1,7 7,9 3,15",
            class: "symbole-rempli",
          }),
        );
      }
      break;
    }
    default:
      break;
  }
  return g;
}

export function creerIconePalette(type) {
  const svg = svgEl("svg", { viewBox: "-40 -26 80 52" });
  svg.appendChild(creerElementSvgSymbole(type));
  return svg;
}

/**
 * Calcule le placement optimal du label et de la valeur (en coordonnées locales
 * autour du centre du composant, toujours droits) pour éviter tout chevauchement
 * avec les broches et les fils.
 */
export function calculerPlacementTextes(composant) {
  const rot = composant.rotation;
  const vertical = rot === 90 || rot === 270;
  const aValeur = Boolean(composant.valeur);

  if (composant.type === "gnd") {
    return {
      label: { x: 0, y: 36, anchor: "middle" },
      valeur: { x: 0, y: 48, anchor: "middle" },
    };
  }

  if (composant.type === "probe") {
    return {
      label: { x: 0, y: -15, anchor: "middle" },
      valeur: { x: 0, y: 22, anchor: "middle" },
    };
  }

  if (composant.type === "source_dc" || composant.type === "source_ac") {
    if (!vertical) {
      return {
        label: { x: -22, y: aValeur ? -3 : 4, anchor: "end" },
        valeur: { x: -22, y: 11, anchor: "end" },
      };
    }
    return {
      label: { x: 0, y: -22, anchor: "middle" },
      valeur: { x: 0, y: 30, anchor: "middle" },
    };
  }

  if (composant.type === "transistor_npn" || composant.type === "transistor_pnp") {
    if (rot === 0) {
      return {
        label: { x: -12, y: -22, anchor: "end" },
        valeur: { x: -12, y: 28, anchor: "end" },
      };
    }
    if (rot === 180) {
      return {
        label: { x: 12, y: -22, anchor: "start" },
        valeur: { x: 12, y: 28, anchor: "start" },
      };
    }
    return {
      label: { x: 24, y: aValeur ? -3 : 4, anchor: "start" },
      valeur: { x: 24, y: 11, anchor: "start" },
    };
  }

  // Dipôles horizontaux par défaut (resistor, capacitor, inductor, diode, led, switch)
  if (vertical) {
    const decalageX = composant.type === "led" ? 24 : 20;
    return {
      label: { x: decalageX, y: aValeur ? -3 : 4, anchor: "start" },
      valeur: { x: decalageX, y: 11, anchor: "start" },
    };
  }

  return {
    label: { x: 0, y: composant.type === "led" ? -24 : -16, anchor: "middle" },
    valeur: { x: 0, y: 25, anchor: "middle" },
  };
}
