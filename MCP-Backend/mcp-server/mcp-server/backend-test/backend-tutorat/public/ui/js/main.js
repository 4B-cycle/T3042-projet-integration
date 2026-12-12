import {
  chargerCircuit,
  enregistrerSolution,
  lireTokenUrl,
  verifierCircuit,
} from "./api.js";
import { AtelierCanvas } from "./canvas.js";
import {
  CATALOGUE_COMPOSANTS,
  TYPES_COMPOSANTS,
  creerIconePalette,
  genererIdComposant,
} from "./components.js";

function clonerSchema(schema) {
  return JSON.parse(JSON.stringify(schema ?? { composants: [], fils: [] }));
}

function genererIdFil(fils) {
  const ids = new Set(fils.map((f) => f.id));
  let i = 1;
  while (ids.has(`w${i}`)) i++;
  return `w${i}`;
}

const els = {
  ecranErreur: document.getElementById("ecran-erreur"),
  messageErreur: document.getElementById("message-erreur"),
  appShell: document.getElementById("app-shell"),
  titreExercice: document.getElementById("titre-exercice"),
  badgeMatiere: document.getElementById("badge-matiere"),
  badgeTypeCircuit: document.getElementById("badge-type-circuit"),
  badgeMode: document.getElementById("badge-mode"),
  texteEnonce: document.getElementById("texte-enonce"),
  listeComposants: document.getElementById("liste-composants"),
  infoPalette: document.getElementById("info-palette"),

  btnOutilSelect: document.getElementById("btn-outil-select"),
  btnOutilFil: document.getElementById("btn-outil-fil"),
  btnOutilSonde: document.getElementById("btn-outil-sonde"),
  btnPivoter: document.getElementById("btn-pivoter"),
  btnSupprimer: document.getElementById("btn-supprimer"),
  btnAnnuler: document.getElementById("btn-annuler"),
  btnReinitialiser: document.getElementById("btn-reinitialiser"),
  btnZoomMoins: document.getElementById("btn-zoom-moins"),
  btnZoomPlus: document.getElementById("btn-zoom-plus"),
  btnCentrer: document.getElementById("btn-centrer"),
  indicateurZoom: document.getElementById("indicateur-zoom"),

  btnVerifier: document.getElementById("btn-verifier"),
  controlesProfTop: document.getElementById("controles-prof-top"),
  btnModeInitial: document.getElementById("btn-mode-initial"),
  btnModeSolution: document.getElementById("btn-mode-solution"),
  btnEnregistrerProf: document.getElementById("btn-enregistrer-prof"),
  banniereProf: document.getElementById("banniere-prof"),
  texteBanniereProf: document.getElementById("texte-banniere-prof"),
  statutSauvegarde: document.getElementById("statut-sauvegarde"),
  carteProf: document.getElementById("carte-prof"),
  selectTypeCircuit: document.getElementById("select-type-circuit"),
  listeAutorisesProf: document.getElementById("liste-autorises-prof"),

  coordCurseur: document.getElementById("coord-curseur"),
  modeActionEtat: document.getElementById("mode-action-etat"),
  compteurElements: document.getElementById("compteur-elements"),

  inspecteurVide: document.getElementById("inspecteur-vide"),
  inspecteurComposant: document.getElementById("inspecteur-composant"),
  inspecteurFil: document.getElementById("inspecteur-fil"),
  inputCompId: document.getElementById("input-comp-id"),
  inputCompType: document.getElementById("input-comp-type"),
  inputCompLabel: document.getElementById("input-comp-label"),
  inputCompValeur: document.getElementById("input-comp-valeur"),
  infoRotation: document.getElementById("info-rotation"),
  btnInspecteurPivoter: document.getElementById("btn-inspecteur-pivoter"),
  infoFil: document.getElementById("info-fil"),
  btnSupprimerFil: document.getElementById("btn-supprimer-fil"),

  contenuSonde: document.getElementById("contenu-sonde"),
  etatElectriqueGlobal: document.getElementById("etat-electrique-global"),

  badgeScore: document.getElementById("badge-score"),
  contenuResultats: document.getElementById("contenu-resultats"),
  listeDiagnostics: document.getElementById("liste-diagnostics"),
};

const state = {
  token: "",
  mode: "etudiant",
  typeCircuit: "filtre_rc",
  composantsAutorises: [],
  schemaInitialReference: { composants: [], fils: [] },
  schemaInitial: { composants: [], fils: [] },
  schemaSolution: { composants: [], fils: [] },
  ongletProf: "solution", // "initial" | "solution"
  historique: [],
  selection: null,
  analyse: null,
};

function schemaActif() {
  if (state.mode === "prof" && state.ongletProf === "solution") {
    return state.schemaSolution;
  }
  return state.schemaInitial;
}

function sauvegarderHistorique() {
  state.historique.push(clonerSchema(schemaActif()));
  if (state.historique.length > 40) state.historique.shift();
  els.btnAnnuler.disabled = state.historique.length === 0;
}

function afficherErreurFatale(message) {
  els.messageErreur.textContent = message;
  els.ecranErreur.classList.remove("cache");
}

function mettreAJourCompteur() {
  const s = schemaActif();
  els.compteurElements.textContent = `${s.composants.length} composant(s) · ${s.fils.length} fil(s)`;
}

function mettreAJourBoutonsOutils(actif) {
  els.btnOutilSelect.classList.toggle("actif", actif === "select");
  els.btnOutilFil.classList.toggle("actif", actif === "fil");
  els.btnOutilSonde.classList.toggle("actif", actif === "sonde");

  const libelles = {
    select: "Outil : Sélection",
    fil: "Outil : Fil (cliquer pour tracer, double-clic pour finir)",
    sonde: "Outil : Sonde (cliquer un fil/broche ou un interrupteur)",
    placer: "Outil : Placement (R pour pivoter, Échap pour annuler)",
  };
  els.modeActionEtat.textContent = libelles[actif] ?? "Outil : Sélection";

  for (const btn of els.listeComposants.querySelectorAll(".item-palette")) {
    btn.classList.toggle("actif", btn.dataset.type === canvas.typeAPlacer);
  }
}

function mettreAJourInspecteur() {
  const sel = state.selection;
  els.inspecteurVide.classList.add("cache");
  els.inspecteurComposant.classList.add("cache");
  els.inspecteurFil.classList.add("cache");

  if (!sel) {
    els.inspecteurVide.classList.remove("cache");
    return;
  }

  const s = schemaActif();
  if (sel.kind === "composant") {
    const comp = s.composants.find((c) => c.id === sel.id);
    if (!comp) {
      els.inspecteurVide.classList.remove("cache");
      return;
    }
    els.inspecteurComposant.classList.remove("cache");
    els.inputCompId.value = comp.id;
    els.inputCompType.value = CATALOGUE_COMPOSANTS[comp.type]?.libelle ?? comp.type;
    els.inputCompLabel.value = comp.label ?? "";
    els.inputCompValeur.value = comp.valeur ?? "";
    els.infoRotation.textContent = `Rotation : ${comp.rotation}°`;
    return;
  }

  if (sel.kind === "fil") {
    const fil = s.fils.find((f) => f.id === sel.id);
    if (!fil) {
      els.inspecteurVide.classList.remove("cache");
      return;
    }
    els.inspecteurFil.classList.remove("cache");
    els.infoFil.textContent = `Fil ${fil.id} (${fil.points.length} sommets)`;
  }
}

function mettreAJourEtatElectrique(analyse) {
  state.analyse = analyse;
  els.etatElectriqueGlobal.replaceChildren();

  if (analyse.courtCircuitSource) {
    const alerte = document.createElement("div");
    alerte.className = "alerte-elec";
    alerte.textContent = "Court-circuit direct détecté sur une source !";
    els.etatElectriqueGlobal.appendChild(alerte);
  }

  if (analyse.ledsAllumees.size > 0) {
    const info = document.createElement("div");
    info.className = "info-elec";
    info.textContent = `LED(s) alimentée(s) : ${Array.from(analyse.ledsAllumees).join(", ")}`;
    els.etatElectriqueGlobal.appendChild(info);
  }

  if (analyse.brochesFlottantes.length > 0) {
    const info = document.createElement("div");
    info.className = "texte-secondaire";
    info.textContent = `Broches non reliées : ${analyse.brochesFlottantes.length}`;
    els.etatElectriqueGlobal.appendChild(info);
  }
}

function afficherInfoSonde(nodeId) {
  const analyse = state.analyse;
  if (!analyse) return;
  const noeud = analyse.noeudsParId.get(nodeId);
  if (!noeud) return;

  const potentiel = analyse.potentiels.get(nodeId) ?? "Potentiel intermédiaire / flottant";
  const conns = noeud.connexions.map((c) => `${c.composantId}.${c.broche}`);

  els.contenuSonde.replaceChildren();
  const titre = document.createElement("div");
  const strong = document.createElement("strong");
  strong.textContent = `Nœud ${noeud.id} — ${potentiel}`;
  titre.appendChild(strong);

  const detail = document.createElement("div");
  detail.className = "texte-secondaire";
  detail.textContent =
    conns.length > 0
      ? `Broches reliées (${conns.length}) : ${conns.join(", ")}`
      : "Fil isolé (aucune broche reliée).";

  els.contenuSonde.append(titre, detail);
}

function construirePalette() {
  els.listeComposants.replaceChildren();
  const autorises =
    state.mode === "prof" ? TYPES_COMPOSANTS : state.composantsAutorises;

  for (const type of autorises) {
    const modele = CATALOGUE_COMPOSANTS[type];
    if (!modele) continue;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "item-palette";
    btn.dataset.type = type;

    const icone = creerIconePalette(type);
    const nom = document.createElement("span");
    nom.className = "item-palette-nom";
    nom.textContent = modele.libelle;

    btn.append(icone, nom);
    btn.addEventListener("click", () => {
      if (canvas.typeAPlacer === type) {
        canvas.setTypeAPlacer(null);
        mettreAJourBoutonsOutils("select");
      } else {
        canvas.setTypeAPlacer(type);
        mettreAJourBoutonsOutils("placer");
      }
    });
    els.listeComposants.appendChild(btn);
  }
}

function construireConfigProf() {
  els.selectTypeCircuit.value = state.typeCircuit;
  els.listeAutorisesProf.replaceChildren();

  for (const type of TYPES_COMPOSANTS) {
    const modele = CATALOGUE_COMPOSANTS[type];
    const label = document.createElement("label");
    label.className = "case-autorise";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.value = type;
    cb.checked = state.composantsAutorises.includes(type);
    cb.addEventListener("change", () => {
      const coches = Array.from(
        els.listeAutorisesProf.querySelectorAll("input:checked"),
      ).map((i) => i.value);
      state.composantsAutorises = coches;
    });

    const span = document.createElement("span");
    span.textContent = modele.libelle;

    label.append(cb, span);
    els.listeAutorisesProf.appendChild(label);
  }
}

function pivoterSelection() {
  const sel = state.selection;
  if (!sel || sel.kind !== "composant") return;
  const comp = schemaActif().composants.find((c) => c.id === sel.id);
  if (!comp) return;
  sauvegarderHistorique();
  comp.rotation = (comp.rotation + 90) % 360;
  canvas.setSchema(schemaActif());
  mettreAJourInspecteur();
}

function supprimerSelection() {
  const sel = state.selection;
  if (!sel) return;
  const s = schemaActif();
  sauvegarderHistorique();
  if (sel.kind === "composant") {
    s.composants = s.composants.filter((c) => c.id !== sel.id);
  } else if (sel.kind === "fil") {
    s.fils = s.fils.filter((f) => f.id !== sel.id);
  }
  canvas.setSelection(null);
  canvas.setSchema(s);
  mettreAJourCompteur();
}

function annulerDerniereAction() {
  if (state.historique.length === 0) return;
  const precedent = state.historique.pop();
  if (state.mode === "prof" && state.ongletProf === "solution") {
    state.schemaSolution = precedent;
  } else {
    state.schemaInitial = precedent;
  }
  els.btnAnnuler.disabled = state.historique.length === 0;
  canvas.setSelection(null);
  canvas.setSchema(precedent);
  mettreAJourCompteur();
}

function afficherResultatCorrection(resultat) {
  els.badgeScore.classList.remove("cache", "badge-succes", "badge-echec");
  els.badgeScore.textContent = `${resultat.score} / 100`;
  els.badgeScore.classList.add(resultat.valide ? "badge-succes" : "badge-echec");

  els.contenuResultats.textContent = resultat.valide
    ? "Circuit validé !"
    : "Des erreurs ont été détectées dans le montage :";

  els.listeDiagnostics.replaceChildren();
  canvas.setDiagnosticsHighlight([]);

  for (const diag of resultat.diagnostics) {
    const li = document.createElement("li");
    li.className = `diag-item diag-${diag.severite}`;
    li.textContent = diag.message;

    if (Array.isArray(diag.composantIds) && diag.composantIds.length > 0) {
      li.title = "Cliquer ou survoler pour localiser sur le schéma";
      li.addEventListener("mouseenter", () => canvas.setDiagnosticsHighlight(diag.composantIds));
      li.addEventListener("mouseleave", () => canvas.setDiagnosticsHighlight([]));
      li.addEventListener("click", () => canvas.setDiagnosticsHighlight(diag.composantIds));
    }
    els.listeDiagnostics.appendChild(li);
  }
}

const canvas = new AtelierCanvas(document.getElementById("circuit-svg"), {
  onCursorMove: (pt) => {
    els.coordCurseur.textContent = `Grille : (${pt.x}, ${pt.y})`;
  },
  onZoomChange: (zoom) => {
    els.indicateurZoom.textContent = `${Math.round(zoom * 100)}%`;
  },
  onSelectionChange: (sel) => {
    state.selection = sel;
    mettreAJourInspecteur();
  },
  onAnalyseChange: (analyse) => {
    mettreAJourEtatElectrique(analyse);
  },
  onProbeNode: (nodeId) => {
    afficherInfoSonde(nodeId);
  },
  onPlaceComponent: (type, x, y, rotation) => {
    const s = schemaActif();
    sauvegarderHistorique();
    const modele = CATALOGUE_COMPOSANTS[type];
    const id = genererIdComposant(type, s.composants);
    const comp = {
      id,
      type,
      x,
      y,
      rotation,
      ...(modele?.valeurDefaut ? { valeur: modele.valeurDefaut } : {}),
    };
    s.composants.push(comp);
    canvas.setTypeAPlacer(null);
    mettreAJourBoutonsOutils("select");
    canvas.setSelection({ kind: "composant", id });
    canvas.setSchema(s);
    mettreAJourCompteur();
  },
  onAddWire: (points) => {
    const s = schemaActif();
    sauvegarderHistorique();
    const id = genererIdFil(s.fils);
    s.fils.push({ id, points });
    canvas.setSchema(s);
    mettreAJourCompteur();
  },
  onBeforeDragMutate: () => {
    sauvegarderHistorique();
  },
  onAfterMutate: () => {
    mettreAJourCompteur();
  },
});

// Événements barre d'outils
els.btnOutilSelect.addEventListener("click", () => {
  canvas.setOutil("select");
  mettreAJourBoutonsOutils("select");
});
els.btnOutilFil.addEventListener("click", () => {
  canvas.setOutil("fil");
  mettreAJourBoutonsOutils("fil");
});
els.btnOutilSonde.addEventListener("click", () => {
  canvas.setOutil("sonde");
  mettreAJourBoutonsOutils("sonde");
});
els.btnPivoter.addEventListener("click", () => {
  if (!canvas.pivoterApercuOuSelection()) pivoterSelection();
});
els.btnInspecteurPivoter.addEventListener("click", pivoterSelection);
els.btnSupprimer.addEventListener("click", supprimerSelection);
els.btnSupprimerFil.addEventListener("click", supprimerSelection);
els.btnAnnuler.addEventListener("click", annulerDerniereAction);

els.btnReinitialiser.addEventListener("click", () => {
  sauvegarderHistorique();
  const copie = clonerSchema(state.schemaInitialReference);
  if (state.mode === "prof" && state.ongletProf === "solution") {
    state.schemaSolution = copie;
  } else {
    state.schemaInitial = copie;
  }
  canvas.setSelection(null);
  canvas.setSchema(copie);
  mettreAJourCompteur();
});

els.btnZoomMoins.addEventListener("click", () => canvas.zoomer(0.85));
els.btnZoomPlus.addEventListener("click", () => canvas.zoomer(1.18));
els.btnCentrer.addEventListener("click", () => canvas.centrerVue());

els.inputCompLabel.addEventListener("change", () => {
  if (state.selection?.kind !== "composant") return;
  const comp = schemaActif().composants.find((c) => c.id === state.selection.id);
  if (!comp) return;
  sauvegarderHistorique();
  const val = els.inputCompLabel.value.trim();
  if (val) comp.label = val;
  else delete comp.label;
  canvas.render();
});

els.inputCompValeur.addEventListener("change", () => {
  if (state.selection?.kind !== "composant") return;
  const comp = schemaActif().composants.find((c) => c.id === state.selection.id);
  if (!comp) return;
  sauvegarderHistorique();
  const val = els.inputCompValeur.value.trim();
  if (val) comp.valeur = val;
  else delete comp.valeur;
  canvas.setSchema(schemaActif());
});

els.btnVerifier.addEventListener("click", async () => {
  els.btnVerifier.disabled = true;
  try {
    const resultat = await verifierCircuit(state.token, schemaActif());
    afficherResultatCorrection(resultat);
  } catch (err) {
    els.contenuResultats.textContent = err.message;
  } finally {
    els.btnVerifier.disabled = false;
  }
});

// Mode Professeur
function basculerOngletProf(onglet) {
  state.ongletProf = onglet;
  state.historique = [];
  els.btnAnnuler.disabled = true;
  els.btnModeInitial.classList.toggle("actif", onglet === "initial");
  els.btnModeSolution.classList.toggle("actif", onglet === "solution");
  els.texteBanniereProf.textContent =
    onglet === "solution"
      ? "Édition du schéma SOLUTION (référence de correction)"
      : "Édition du schéma INITIAL (fourni à l'étudiant)";
  canvas.setSelection(null);
  canvas.setSchema(schemaActif());
  mettreAJourCompteur();
  canvas.centrerVue();
}

els.btnModeInitial.addEventListener("click", () => basculerOngletProf("initial"));
els.btnModeSolution.addEventListener("click", () => basculerOngletProf("solution"));
els.selectTypeCircuit.addEventListener("change", () => {
  state.typeCircuit = els.selectTypeCircuit.value;
  els.badgeTypeCircuit.textContent = state.typeCircuit;
});

els.btnEnregistrerProf.addEventListener("click", async () => {
  if (state.composantsAutorises.length === 0) {
    els.statutSauvegarde.textContent = "Sélectionne au moins un composant autorisé.";
    return;
  }
  els.btnEnregistrerProf.disabled = true;
  els.statutSauvegarde.textContent = "Enregistrement...";
  try {
    await enregistrerSolution(state.token, {
      type_circuit: state.typeCircuit,
      schema_initial: state.schemaInitial,
      schema_solution: state.schemaSolution,
      composants_autorises: state.composantsAutorises,
    });
    state.schemaInitialReference = clonerSchema(state.schemaInitial);
    els.statutSauvegarde.textContent = "Enregistré dans la base !";
    setTimeout(() => {
      els.statutSauvegarde.textContent = "";
    }, 3500);
  } catch (err) {
    els.statutSauvegarde.textContent = `Erreur : ${err.message}`;
  } finally {
    els.btnEnregistrerProf.disabled = false;
  }
});

// Raccourcis clavier globaux
window.addEventListener("keydown", (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    annulerDerniereAction();
    return;
  }

  switch (e.key.toLowerCase()) {
    case "v":
      canvas.setOutil("select");
      mettreAJourBoutonsOutils("select");
      break;
    case "w":
      canvas.setOutil("fil");
      mettreAJourBoutonsOutils("fil");
      break;
    case "p":
      canvas.setOutil("sonde");
      mettreAJourBoutonsOutils("sonde");
      break;
    case "r":
      if (!canvas.pivoterApercuOuSelection()) pivoterSelection();
      break;
    case "delete":
    case "backspace":
      supprimerSelection();
      break;
    case "escape":
      if (canvas.annulerActionEnCours()) {
        mettreAJourBoutonsOutils(canvas.outil);
      } else {
        canvas.setSelection(null);
      }
      break;
    default:
      break;
  }
});

// Initialisation au chargement
async function initialiser() {
  state.token = lireTokenUrl();
  if (!state.token) {
    afficherErreurFatale("Aucun jeton d'accès (?token=...) n'est présent dans l'URL.");
    return;
  }

  try {
    const data = await chargerCircuit(state.token);
    state.mode = data.mode;
    state.typeCircuit = data.type_circuit;
    state.composantsAutorises = Array.isArray(data.composants_autorises)
      ? data.composants_autorises
      : [...TYPES_COMPOSANTS];

    state.schemaInitialReference = clonerSchema(data.schema_initial);
    state.schemaInitial = clonerSchema(data.schema_initial);
    state.schemaSolution = data.schema_solution
      ? clonerSchema(data.schema_solution)
      : clonerSchema(data.schema_initial);

    els.titreExercice.textContent = data.exercice?.titre ?? "Atelier Électronique";
    els.badgeMatiere.textContent = data.exercice?.matiere ?? "Électronique";
    els.badgeTypeCircuit.textContent = state.typeCircuit;
    els.texteEnonce.textContent = data.exercice?.enonce ?? "";

    if (state.mode === "prof") {
      els.badgeMode.textContent = "Mode Professeur";
      els.badgeMode.classList.remove("badge-etudiant");
      els.badgeMode.classList.add("badge-prof");
      els.controlesProfTop.classList.remove("cache");
      els.banniereProf.classList.remove("cache");
      els.carteProf.classList.remove("cache");
      els.btnVerifier.textContent = "Tester la correction";
      els.infoPalette.textContent = "Palette complète";
      construireConfigProf();
    } else {
      els.badgeMode.textContent = "Mode Étudiant";
    }

    construirePalette();
    els.btnAnnuler.disabled = true;
    canvas.setSchema(schemaActif());
    mettreAJourCompteur();
    canvas.centrerVue();
  } catch (err) {
    afficherErreurFatale(err.message || "Impossible de charger le schéma.");
  }
}

initialiser();
