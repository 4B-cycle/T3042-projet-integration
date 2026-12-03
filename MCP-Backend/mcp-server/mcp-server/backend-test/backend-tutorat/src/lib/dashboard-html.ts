import type { CaseExercice, Chapitre, Statut, TableauEtudiant } from "./chapitres.js";
import { SEUIL_ACQUIS, SEUIL_EN_PROGRES } from "./chapitres.js";

// Page du dashboard : un seul fichier HTML, SANS JavaScript et sans ressource externe (polices,
// images, scripts). Elle est donc servie avec une politique de sécurité très stricte (voir routes/dashboard.ts)
// et s'affiche partout. Tout texte venant de la base passe par echapper() avant d'entrer dans la page.

const echapper = (texte: string) =>
  texte.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

const FUSEAU = "Europe/Brussels";
const jourCourt = (iso: string) =>
  new Intl.DateTimeFormat("fr-BE", { day: "numeric", month: "short", timeZone: FUSEAU }).format(new Date(iso));
const heure = (d: Date) => new Intl.DateTimeFormat("fr-BE", { hour: "2-digit", minute: "2-digit", timeZone: FUSEAU }).format(d);
const jourLong = (iso: string) =>
  new Intl.DateTimeFormat("fr-BE", { day: "numeric", month: "long", timeZone: FUSEAU }).format(new Date(iso));

const LIBELLE_STATUT: Record<Statut, string> = {
  acquis: "Acquis",
  en_progres: "En progrès",
  a_travailler: "À travailler",
  pas_commence: "Pas commencé",
  sans_exercice: "Pas d’exercice",
};

const majuscule = (t: string) => (t.length > 0 ? t.charAt(0).toLocaleUpperCase("fr") + t.slice(1) : t);

const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

function carre(c: CaseExercice): string {
  const etat = { reussi: "réussi", a_retravailler: "à retravailler", pas_fait: "pas encore fait" }[c.etat];
  const essais = c.tentatives > 0 ? ` (${pluriel(c.tentatives, "essai", "essais")})` : "";
  const texte = `Niveau ${c.niveau} : ${etat}${essais}`;
  return `<li class="case ${c.etat}" role="img" aria-label="${echapper(texte)}" title="${echapper(texte)}">${c.niveau}</li>`;
}

type Reperes = { id: (c: Chapitre) => string; numero: (c: Chapitre) => number | undefined };

function ligneChapitre(c: Chapitre, reperes: Reperes): string {
  const id = reperes.id(c);
  const numero = reperes.numero(c);
  const pct = c.maitrise === null ? "–" : `${c.maitrise}<small>&nbsp;%</small>`;
  const resume =
    c.exercices_total === 0
      ? "Aucun exercice pour ce chapitre pour l’instant."
      : c.exercices_tentes === 0
        ? `${pluriel(c.exercices_total, "exercice", "exercices")} à faire. Rien de commencé.`
        : `${c.exercices_reussis} sur ${pluriel(c.exercices_total, "exercice réussi", "exercices réussis")}` +
          (c.derniere_activite ? ` · dernier essai le ${echapper(jourCourt(c.derniere_activite))}` : "");
  const cases = c.cases.length > 0 ? `<ul class="cases" aria-label="Exercices du chapitre">${c.cases.map(carre).join("")}</ul>` : "";
  return `
    <article class="chapitre ${c.statut}" id="${id}">
      <p class="pct" aria-label="${c.maitrise === null ? "Pas de pourcentage" : `${c.maitrise} pour cent de maîtrise`}">${pct}</p>
      <div class="corps">
        <h3>${numero !== undefined ? `<span class="num">${numero}</span>` : ""}${echapper(c.titre)} <span class="statut">${LIBELLE_STATUT[c.statut]}</span></h3>
        ${cases}
        <p class="meta">${resume}</p>
      </div>
    </article>`;
}

function barresResume(t: TableauEtudiant, reperes: Reperes): string {
  const tous = t.matieres.flatMap((m) => m.chapitres).filter((c) => c.exercices_total > 0);
  if (tous.length === 0) return "";
  const barres = tous
    .map((c) => {
      const h = Math.max(4, c.maitrise ?? 0);
      const texte = `${c.titre} : ${c.maitrise ?? 0} %`;
      return `<li><a href="#${reperes.id(c)}" class="barre ${c.statut}" title="${echapper(texte)}" aria-label="${echapper(texte)}"><span style="height:${h}%"></span></a><em>${reperes.numero(c)}</em></li>`;
    })
    .join("");
  return `<ol class="barres" aria-label="Maîtrise par chapitre">${barres}</ol>`;
}

export function rendreDashboard(t: TableauEtudiant, options: { expireA?: Date } = {}): string {
  const plat = t.matieres.flatMap((m) => m.chapitres);
  const numeros = new Map<Chapitre, number>();
  plat.filter((c) => c.exercices_total > 0).forEach((c, i) => numeros.set(c, i + 1));
  const reperes: Reperes = {
    id: (c) => (c.cours_id !== null ? `chap-${c.cours_id}` : `chap-general-${plat.indexOf(c)}`),
    numero: (c) => numeros.get(c),
  };
  const aucunExercice = t.exercices_total === 0;
  const rienFait = !aucunExercice && t.exercices_tentes === 0;

  const phrase = aucunExercice
    ? "Aucun exercice n’est encore rattaché à un chapitre."
    : rienFait
      ? `Tu n’as pas encore commencé. ${pluriel(t.exercices_total, "exercice t’attend", "exercices t’attendent")}.`
      : `${t.chapitres_acquis} chapitre${t.chapitres_acquis > 1 ? "s" : ""} acquis sur ${t.chapitres_total}. ` +
        `${t.exercices_reussis} exercice${t.exercices_reussis > 1 ? "s" : ""} réussi${t.exercices_reussis > 1 ? "s" : ""} sur ${t.exercices_total}.`;

  const vide =
    aucunExercice || rienFait
      ? `<p class="invite">Demande à ton assistant de te proposer un exercice, puis enregistre ton résultat : ce tableau se remplira tout seul.</p>`
      : "";

  const sections = t.matieres
    .map((m) => {
      const lignes = m.chapitres.map((c) => ligneChapitre(c, reperes)).join("");
      return `
    <section class="matiere" aria-label="${echapper(majuscule(m.matiere))}">
      <header>
        <h2>${echapper(majuscule(m.matiere))}</h2>
        <p class="pct-matiere">${m.maitrise === null ? "–" : `${m.maitrise}&nbsp;%`}</p>
      </header>
      ${lignes}
    </section>`;
    })
    .join("");

  const expiration = options.expireA
    ? `<p class="pied">Ce lien est valable jusqu’à ${echapper(heure(options.expireA))}. Redemande ton dashboard à l’assistant pour l’actualiser.</p>`
    : "";

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<title>Où j’en suis dans le cours</title>
<style>
:root{
  --fond:#eef1f4; --surface:#ffffff; --encre:#1b2a41; --douce:#56677d; --trait:#d6dde6; --trait-fort:#aab6c4;
  --acquis:#1c8458; --progres:#b06f0f; --travailler:#c8412f; --neutre:#7a8899;
  --acquis-fond:#e3f3ec; --travailler-fond:#fbe7e3;
}
@media (prefers-color-scheme:dark){
  :root{
    --fond:#0e141b; --surface:#16202b; --encre:#e8eef5; --douce:#9badbf; --trait:#263445; --trait-fort:#4a5c70;
    --acquis:#4cc38a; --progres:#e3a94a; --travailler:#f27c6b; --neutre:#8394a7;
    --acquis-fond:#14392b; --travailler-fond:#3f1e1a;
  }
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--fond);color:var(--encre);
  font:16px/1.5 "Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif}
main{max-width:860px;margin:0 auto;padding:28px 18px 56px}
h1,h2,h3,p,ul,ol{margin:0;padding:0}
ul,ol{list-style:none}
.entete{display:grid;grid-template-columns:auto 1fr;gap:6px 28px;align-items:end;margin-bottom:22px}
.entete h1{grid-column:1/-1;font-size:1.05rem;font-weight:600;color:var(--douce);letter-spacing:.01em}
.global{font-size:clamp(4.4rem,16vw,7rem);line-height:.9;font-weight:700;letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.global small{font-size:.38em;font-weight:600;letter-spacing:0;margin-left:.08em;color:var(--douce)}
.resume{padding-bottom:.35rem}
.resume .phrase{font-size:1.1rem;font-weight:600;max-width:34ch}
.barres{display:flex;gap:10px;align-items:flex-end;margin-top:14px;overflow-x:auto;padding-bottom:2px}
.barres li{display:flex;flex-direction:column;align-items:center;gap:4px}
.barres em{font-style:normal;font-size:.72rem;color:var(--douce);font-variant-numeric:tabular-nums}
.barre{display:flex;align-items:flex-end;width:26px;height:64px;border-radius:5px;background:var(--trait);overflow:hidden;text-decoration:none}
.barre span{display:block;width:100%;background:var(--neutre)}
.barre.acquis span{background:var(--acquis)} .barre.en_progres span{background:var(--progres)} .barre.a_travailler span{background:var(--travailler)}
.barre:focus-visible{outline:3px solid var(--encre);outline-offset:2px}
.invite{margin:0 0 20px;padding:14px 16px;border-radius:14px;background:var(--surface);border:1px dashed var(--trait-fort);color:var(--douce)}
.legende{display:flex;flex-wrap:wrap;gap:6px 18px;margin:0 0 22px;font-size:.86rem;color:var(--douce)}
.legende span{display:inline-flex;align-items:center;gap:7px}
.case{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:5px;font-size:.78rem;font-weight:700;font-variant-numeric:tabular-nums;border:2px solid transparent}
.case.reussi{background:var(--acquis);color:#fff}
.case.a_retravailler{background:var(--travailler);color:#fff}
.case.pas_fait{border:2px dashed var(--trait-fort);color:var(--douce)}
@media (prefers-color-scheme:dark){.case.reussi,.case.a_retravailler{color:#0e141b}}
.matiere{background:var(--surface);border:1px solid var(--trait);border-radius:14px;margin-bottom:18px;overflow:hidden}
.matiere>header{display:flex;justify-content:space-between;align-items:baseline;padding:14px 18px 12px;border-bottom:1px solid var(--trait)}
.matiere h2{font-size:1.15rem;text-transform:none}
.pct-matiere{font-weight:700;font-variant-numeric:tabular-nums;color:var(--douce)}
.chapitre{display:grid;grid-template-columns:5.4rem 1fr;gap:4px 14px;padding:16px 18px;border-top:1px solid var(--trait)}
.matiere>header+.chapitre{border-top:0}
.pct{font-size:2.5rem;line-height:1;font-weight:700;letter-spacing:-.03em;font-variant-numeric:tabular-nums;color:var(--neutre)}
.pct small{font-size:.45em;letter-spacing:0;margin-left:.05em}
.chapitre.acquis .pct{color:var(--acquis)} .chapitre.en_progres .pct{color:var(--progres)} .chapitre.a_travailler .pct{color:var(--travailler)}
.chapitre h3{font-size:1.05rem;font-weight:600;line-height:1.3}
.num{display:inline-block;min-width:1.5em;margin-right:6px;font-size:.8rem;font-weight:600;color:var(--douce);font-variant-numeric:tabular-nums}
.statut{display:inline-block;margin-left:8px;font-size:.82rem;font-weight:600;color:var(--neutre);white-space:nowrap}
.chapitre.acquis .statut{color:var(--acquis)} .chapitre.en_progres .statut{color:var(--progres)} .chapitre.a_travailler .statut{color:var(--travailler)}
.cases{display:flex;flex-wrap:wrap;gap:6px;margin:9px 0 8px}
.meta{font-size:.9rem;color:var(--douce)}
.chapitre.sans_exercice .pct{font-size:1.8rem}
.chapitre:target{background:var(--acquis-fond)}
@media (prefers-color-scheme:dark){.chapitre:target{background:var(--travailler-fond)}}
details{margin-top:8px;color:var(--douce);font-size:.92rem}
summary{cursor:pointer;font-weight:600;color:var(--encre)}
summary:focus-visible{outline:3px solid var(--encre);outline-offset:3px;border-radius:4px}
details p{margin-top:8px;max-width:62ch}
.pied{margin-top:18px;font-size:.86rem;color:var(--douce)}
@media (max-width:520px){
  .entete{grid-template-columns:1fr}
  .chapitre{grid-template-columns:4.9rem 1fr;gap:4px 10px;padding:14px}
  .pct{font-size:1.9rem}
}
</style>
</head>
<body>
<main>
  <header class="entete">
    <h1>Où j’en suis dans le cours, au ${echapper(jourLong(t.genere_le))}</h1>
    <p class="global" aria-label="${t.maitrise_globale === null ? "Pas de pourcentage global" : `${t.maitrise_globale} pour cent de maîtrise globale`}">${t.maitrise_globale === null ? "–" : `${t.maitrise_globale}<small>&nbsp;%</small>`}</p>
    <div class="resume">
      <p class="phrase">${echapper(phrase)}</p>
      ${barresResume(t, reperes)}
    </div>
  </header>
  ${vide}
  <p class="legende" aria-label="Légende">
    <span><i class="case reussi">2</i>Réussi</span>
    <span><i class="case a_retravailler">2</i>À retravailler</span>
    <span><i class="case pas_fait">2</i>Pas encore fait</span>
    <span>Le chiffre dans le carré est le niveau de l’exercice.</span>
  </p>
  ${sections}
  <details>
    <summary>Comment est calculé le pourcentage ?</summary>
    <p>Pour chaque exercice, on garde ton dernier résultat : réussi compte pour 1, raté pour 0, et un exercice pas encore fait compte pour 0.
    Les exercices plus difficiles pèsent plus lourd : un exercice de niveau 3 compte trois fois un exercice de niveau 1.
    Le pourcentage indique donc la part du chapitre que tu maîtrises aujourd’hui. Un chapitre est « acquis » à partir de ${SEUIL_ACQUIS} %,
    « en progrès » à partir de ${SEUIL_EN_PROGRES} %, et « à travailler » en dessous.</p>
  </details>
  ${expiration}
</main>
</body>
</html>`;
}

/** Page affichée quand le lien est invalide ou expiré (mêmes règles de sécurité : aucun script). */
export function rendrePageLienInvalide(): string {
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta name="color-scheme" content="light dark"><title>Lien expiré</title>
<style>
body{margin:0;display:grid;min-height:100vh;place-items:center;padding:24px;background:#eef1f4;color:#1b2a41;
font:16px/1.5 "Segoe UI",system-ui,-apple-system,Arial,sans-serif}
@media (prefers-color-scheme:dark){body{background:#0e141b;color:#e8eef5}}
main{max-width:34rem}h1{font-size:1.4rem;margin:0 0 8px}p{margin:0}
</style></head>
<body><main><h1>Ce lien n’est plus valable</h1>
<p>Les liens du dashboard expirent au bout de quelques minutes, pour protéger tes données. Retourne dans le chat et demande à l’assistant « montre-moi mon dashboard » pour en obtenir un nouveau.</p></main></body></html>`;
}
