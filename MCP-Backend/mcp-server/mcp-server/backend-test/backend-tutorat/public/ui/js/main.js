import {
  chargerCircuit,
  enregistrerSolution,
  lireTokenUrl,
  verifierCircuit,
} from "./api.js";
import { AtelierCanvas } from "./canvas.js";
import {
  CATALOGUE_COMPOSANTS,
  TYPES_COMPOSANTS_MVP,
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
  badgeMode: document.getElementById("badge-mode"),
  texteEnonce: document.getElementById("texte-enonce"),
  inputEnonceProf: document.getElementById("input-enonce-prof"),
  listeComposants: document.getElementById("liste-composants"),
  infoPalette: document.getElementById("info-palette"),

  btnOutilSelect: document.getElementById("btn-outil-select"),
  btnOutilFil: document.getElementById("btn-outil-fil"),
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

  carteInspecteur: document.getElementById("carte-inspecteur"),
  inspecteurVide: document.getElementById("inspecteur-vide"),
  inspecteurComposant: document.getElementById("inspecteur-composant"),
  inspecteurFil: document.getElementById("inspecteur-fil"),
  inputCompId: document.getElementById("input-comp-id"),
  inputCompType: document.getElementById("input-comp-type"),
  inputCompLabel: document.getElementById("input-comp-label"),
  inputCompValeur: document.getElementById("input-comp-valeur"),
  infoRotation: document.getElementById("info-rotation"),
  btnInspecteurPivoter: document.getElementById("btn-inspecteur-pivoter"),
  badgeVerrouille: document.getElementById("badge-verrouille"),
  infoFil: document.getElementById("info-fil"),
  btnSupprimerFil: document.getElementById("btn-supprimer-fil"),

  carteResultats: document.getElementById("carte-resultats"),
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
  idsVerrouilles: new Set(),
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

function mettreAJourBoutonsOutils(actif) {
  els.btnOutilSelect.classList.toggle("actif", actif === "select");
  els.btnOutilFil.classList.toggle("actif", actif === "fil");

  for (const btn of els.listeComposants.querySelectorAll(".item-palette")) {
    const estActif = actif === "placer" && btn.dataset.type === canvas.typeAPlacer;
    btn.classList.toggle("actif", estActif);
    if (!estActif) {
      btn.blur();
    }
  }
}

function mettreAJourInspecteur() {
  const sel = state.selection;
  els.inspecteurVide.classList.add("cache");
  els.inspecteurComposant.classList.add("cache");
  els.inspecteurFil.classList.add("cache");

  if (!sel) {
    els.carteInspecteur.classList.add("cache");
    els.btnSupprimer.disabled = true;
    return;
  }

  const s = schemaActif();
  if (sel.kind === "composant") {
    const comp = s.composants.find((c) => c.id === sel.id);
    if (!comp) {
      els.carteInspecteur.classList.add("cache");
      els.btnSupprimer.disabled = true;
      return;
    }
    const verrouille = state.mode === "etudiant" && state.idsVerrouilles.has(comp.id);
    els.carteInspecteur.classList.remove("cache");
    els.inspecteurComposant.classList.remove("cache");
    els.inputCompId.value = comp.id;
    els.inputCompType.value = CATALOGUE_COMPOSANTS[comp.type]?.libelle ?? comp.type;
    els.inputCompLabel.value = comp.label ?? "";
    els.inputCompValeur.value = comp.valeur ?? "";
    els.infoRotation.textContent = `Rotation : ${comp.rotation}°`;
    els.badgeVerrouille.classList.toggle("cache", !verrouille);
    els.btnSupprimer.disabled = verrouille;
    return;
  }

  if (sel.kind === "fil") {
    const fil = s.fils.find((f) => f.id === sel.id);
    if (!fil) {
      els.carteInspecteur.classList.add("cache");
      els.btnSupprimer.disabled = true;
      return;
    }
    els.carteInspecteur.classList.remove("cache");
    els.inspecteurFil.classList.remove("cache");
    els.infoFil.textContent = `Fil ${fil.id} (${fil.points.length} sommets)`;
    els.btnSupprimer.disabled = false;
  }
}

function construirePalette() {
  els.listeComposants.replaceChildren();
  const autorises =
    state.mode === "prof"
      ? TYPES_COMPOSANTS_MVP
      : state.composantsAutorises.filter((t) => TYPES_COMPOSANTS_MVP.includes(t));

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

  for (const type of TYPES_COMPOSANTS_MVP) {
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
  if (
    sel.kind === "composant" &&
    state.mode === "etudiant" &&
    state.idsVerrouilles.has(sel.id)
  ) {
    return;
  }
  const s = schemaActif();
  sauvegarderHistorique();
  if (sel.kind === "composant") {
    s.composants = s.composants.filter((c) => c.id !== sel.id);
  } else if (sel.kind === "fil") {
    s.fils = s.fils.filter((f) => f.id !== sel.id);
  }
  canvas.setSelection(null);
  canvas.setSchema(s);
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
}

function afficherResultatCorrection(resultat) {
  els.carteResultats.classList.remove("cache");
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
  onZoomChange: (zoom) => {
    els.indicateurZoom.textContent = `${Math.round(zoom * 100)}%`;
  },
  onSelectionChange: (sel) => {
    state.selection = sel;
    mettreAJourInspecteur();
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
  },
  onAddWire: (points) => {
    const s = schemaActif();
    sauvegarderHistorique();
    const id = genererIdFil(s.fils);
    s.fils.push({ id, points });
    canvas.setSchema(s);
  },
  onBeforeDragMutate: () => {
    sauvegarderHistorique();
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
  els.carteResultats.classList.add("cache");
  canvas.setSelection(null);
  canvas.setSchema(copie);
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
    els.carteResultats.classList.remove("cache");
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
  els.carteResultats.classList.add("cache");
  els.btnModeInitial.classList.toggle("actif", onglet === "initial");
  els.btnModeSolution.classList.toggle("actif", onglet === "solution");
  els.texteBanniereProf.textContent =
    onglet === "solution"
      ? "Édition du schéma SOLUTION (référence de correction)"
      : "Édition du schéma INITIAL (fourni à l'étudiant)";
  canvas.setSelection(null);
  canvas.setSchema(schemaActif());
  requestAnimationFrame(() => canvas.centrerVue());
}

els.btnModeInitial.addEventListener("click", () => basculerOngletProf("initial"));
els.btnModeSolution.addEventListener("click", () => basculerOngletProf("solution"));
els.selectTypeCircuit.addEventListener("change", () => {
  state.typeCircuit = els.selectTypeCircuit.value;
});

els.btnEnregistrerProf.addEventListener("click", async () => {
  if (state.composantsAutorises.length === 0) {
    els.statutSauvegarde.textContent = "Sélectionne au moins un composant autorisé.";
    return;
  }
  const enonceSaisi = els.inputEnonceProf.value.trim();
  els.btnEnregistrerProf.disabled = true;
  els.statutSauvegarde.textContent = "Enregistrement...";
  try {
    await enregistrerSolution(state.token, {
      type_circuit: state.typeCircuit,
      ...(enonceSaisi ? { enonce: enonceSaisi } : {}),
      schema_initial: state.schemaInitial,
      schema_solution: state.schemaSolution,
      composants_autorises: state.composantsAutorises,
    });
    if (enonceSaisi) {
      els.texteEnonce.textContent = enonceSaisi;
    }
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
      : [...TYPES_COMPOSANTS_MVP];

    state.schemaInitialReference = clonerSchema(data.schema_initial);
    state.schemaInitial = clonerSchema(data.schema_initial);
    state.schemaSolution = data.schema_solution
      ? clonerSchema(data.schema_solution)
      : clonerSchema(data.schema_initial);

    els.titreExercice.textContent = data.exercice?.titre ?? "Atelier Électronique";
    els.badgeMatiere.textContent = data.exercice?.matiere ?? "Électronique";
    els.texteEnonce.textContent = data.exercice?.enonce ?? "";

    if (state.mode === "prof") {
      els.badgeMode.textContent = "Mode Professeur";
      els.badgeMode.classList.remove("badge-etudiant");
      els.badgeMode.classList.add("badge-prof");
      els.controlesProfTop.classList.remove("cache");
      els.banniereProf.classList.remove("cache");
      els.carteProf.classList.remove("cache");
      els.texteEnonce.classList.add("cache");
      els.inputEnonceProf.classList.remove("cache");
      els.inputEnonceProf.value = data.exercice?.enonce ?? "";
      els.btnVerifier.textContent = "Tester la correction";
      els.infoPalette.textContent = "Palette complète";
      construireConfigProf();
    } else {
      els.badgeMode.textContent = "Mode Étudiant";
      state.idsVerrouilles = new Set(state.schemaInitialReference.composants.map((c) => c.id));
      canvas.setIdsVerrouilles(state.idsVerrouilles);
    }

    construirePalette();
    els.btnAnnuler.disabled = true;
    els.btnSupprimer.disabled = true;
    canvas.setSchema(schemaActif());
    requestAnimationFrame(() => canvas.centrerVue());
  } catch (err) {
    afficherErreurFatale(err.message || "Impossible de charger le schéma.");
  }
}

initialiser();
