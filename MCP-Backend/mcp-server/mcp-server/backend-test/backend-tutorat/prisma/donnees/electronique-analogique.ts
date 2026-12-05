// Contenu importé depuis les PDF du dossier data/ (cours ELO1 de l'EPHEC).
//
// Comment ce fichier a été fait :
//  - « Electronique 1 Cours v2.6.pdf » est un PDF SCANNÉ (images, pas de texte) :
//    les diapositives ont été lues une par une et résumées à la main.
//  - « Laboratoires d'électronique analogique 2024-2025.pdf » contient du texte :
//    objectifs et matériel repris de chaque laboratoire.
//  - « Elo1 Exos supp.pdf » : les 5 exercices recopiés.
// Les pages indiquées sont les pages du PDF (1 page du cours = 2 diapositives).
// Les énoncés renvoient souvent à un schéma : la page permet à l'étudiant de le retrouver.
//
// Pour ajouter un autre cours : créer un fichier du même format et l'importer dans seed.ts.

export type NiveauExercice = 1 | 2 | 3;

export interface DonneesCours {
  cle: string; // identifiant interne au fichier, sert à relier les exercices à une notion
  titre: string;
  chapitre: string;
  resume: string;
  contenu: string;
  pageDebut: number;
  pageFin: number;
}

export interface DonneesExercice {
  niveau: NiveauExercice;
  enonce: string;
  page: number;
  cours?: string; // cle de la notion travaillée
}

export interface DonneesDocument {
  titre: string;
  fichier: string;
  type: "COURS" | "EXERCICES" | "LABORATOIRE";
  nbPages: number;
  auteurs: string;
  cours: DonneesCours[];
  exercices: DonneesExercice[];
}

export const matiere = { nom: "Électronique analogique", code: "ELO1" };

// ---------------------------------------------------------------------------
// 1. Le cours (94 pages)
// ---------------------------------------------------------------------------

const CH0 = "Introduction";
const CH1 = "Chapitre 1 : les semi-conducteurs";
const CH2 = "Chapitre 2 : les diodes et leurs applications";
const CH3 = "Chapitre 3 : les transistors et leurs applications";
const CH4 = "Chapitre 4 : les amplificateurs opérationnels et leurs applications";

const coursTheorie: DonneesDocument = {
  titre: "Électronique analogique – cours théorique (v2.6)",
  fichier: "Electronique 1 Cours v2.6.pdf",
  type: "COURS",
  nbPages: 94,
  auteurs: "Y. Bouterfa et A. Dewulf (EPHEC)",
  cours: [
    // --- Introduction ---
    {
      cle: "intro-cours",
      titre: "Présentation du cours d'électronique analogique",
      chapitre: CH0,
      resume: "Plan du cours (semi-conducteurs, diodes, transistors, amplis op), prérequis et évaluation.",
      contenu:
        "Après une introduction à l'électronique et aux semi-conducteurs, le cours aborde trois grandes parties : les diodes, les transistors et les amplificateurs opérationnels, avec leurs applications. " +
        "Prérequis : loi d'Ohm, loi des mailles de Kirchhoff, théorème de la moyenne (intégrales), théorème de Thévenin. " +
        "Déroulement : 1 période de cours théorique par semaine, exercices et liens avec les laboratoires. " +
        "Évaluation : un test sur les diodes et un examen en juin sur toute la matière (étudiants avec modalités spécifiques : examen de juin à 100 %). " +
        "Beaucoup d'illustrations viennent du livre de Thomas L. Floyd, « Electronic devices: Electron Flow Version ».",
      pageDebut: 2,
      pageFin: 3,
    },
    {
      cle: "intro-electronique",
      titre: "Introduction à l'électronique",
      chapitre: CH0,
      resume: "Ce qu'est l'électronique, les éléments d'un circuit, composants discrets et circuits intégrés.",
      contenu:
        "L'électronique est une branche de l'électricité où les puissances mises en jeu sont faibles (courants faibles), et une science de l'ingénieur qui étudie et conçoit des structures effectuant un traitement non linéaire des signaux électriques porteurs d'information ou d'énergie. " +
        "Un circuit électronique comprend : un générateur, une protection, un circuit de traitement des signaux et une charge. " +
        "Exemples de circuits de traitement : l'alimentation stabilisée (220 V alternatif vers 12 V continu, avec des diodes), l'amplificateur (signal de microphone amplifié pour un haut-parleur, avec des transistors), la conversion analogique-numérique (avec des amplificateurs opérationnels). " +
        "Composants discrets (diodes, transistors) contre circuits intégrés : l'ampli op LM741 contient 17 transistors bipolaires, 5 diodes, 10 résistances et 1 condensateur. " +
        "Le microprocesseur Intel 4004 (1970) contenait environ 4000 transistors ; les circuits récents en contiennent des centaines de millions (MOS). " +
        "Exemples d'applications : écrêteur à diodes, amplificateur à transistor bipolaire, comparateur à ampli op.",
      pageDebut: 4,
      pageFin: 8,
    },

    // --- Chapitre 1 ---
    {
      cle: "bohr",
      titre: "L'atome de Bohr et les bandes d'énergie",
      chapitre: CH1,
      resume: "Couches électroniques, bande de valence, bande de conduction et gap : isolants, conducteurs et semi-conducteurs.",
      contenu:
        "Dans le modèle de Bohr, l'atome a un noyau (protons et neutrons) autour duquel gravitent des électrons sur des orbites correspondant à des niveaux d'énergie discrets, regroupés en couches électroniques. " +
        "Chaque couche correspond à une bande d'énergie. Au-delà de la bande de valence se trouve la bande de conduction : un électron de valence qui reçoit assez d'énergie pour franchir le gap énergétique devient un électron libre. " +
        "Les bons conducteurs ont un gap quasi nul (bandes qui se chevauchent), les isolants un grand gap. " +
        "Isolants : couche de valence saturée (verre, mica). Conducteurs : très peu d'électrons de valence, facilement libérés (argent, or, aluminium). " +
        "Semi-conducteurs : entre les deux, 4 électrons de valence (silicium Si, germanium Ge).",
      pageDebut: 10,
      pageFin: 12,
    },
    {
      cle: "silicium",
      titre: "Silicium et germanium, réseau cristallin",
      chapitre: CH1,
      resume: "Si et Ge sont les semi-conducteurs de base ; leurs atomes forment un réseau cristallin par liaisons covalentes.",
      contenu:
        "Le silicium (Si) et le germanium (Ge) sont très utilisés dans les diodes et les transistors. Les électrons de valence du Ge sont sur la 4e couche (3e pour le Si) : ils ont plus d'énergie et s'échappent plus facilement, ce qui rend le Ge plus instable à température élevée. C'est pourquoi le silicium est le plus utilisé. " +
        "Les atomes sont liés par des liaisons covalentes : chacun partage ses 4 électrons de valence avec 4 voisins. L'ensemble forme un réseau cristallin, dit intrinsèque s'il ne contient aucune impureté.",
      pageDebut: 12,
      pageFin: 13,
    },
    {
      cle: "courants-sc",
      titre: "Courants dans les semi-conducteurs : électrons et trous",
      chapitre: CH1,
      resume: "Paires électron-trou, recombinaison, courant d'électrons et courant de trous dans un semi-conducteur.",
      contenu:
        "À température ambiante, l'énergie thermique fait sauter quelques électrons de valence dans la bande de conduction : ils deviennent des électrons libres et laissent un trou dans la bande de valence (paire électron-trou). " +
        "La recombinaison a lieu quand un électron de conduction perd de l'énergie et retombe dans un trou. Paires et recombinaisons se produisent en continu. " +
        "Sous une tension, les électrons libres se déplacent vers la borne positive : courant d'électrons dans la bande de conduction. " +
        "Les électrons de valence peuvent aussi sauter de trou en trou : le trou se déplace en sens inverse, c'est le courant de trous dans la bande de valence.",
      pageDebut: 14,
      pageFin: 15,
    },
    {
      cle: "dopage",
      titre: "Dopage des semi-conducteurs (type N et type P)",
      chapitre: CH1,
      resume: "Ajouter des impuretés augmente le nombre de porteurs : électrons libres (type N) ou trous (type P).",
      contenu:
        "Un semi-conducteur pur conduit mal. Le dopage consiste à ajouter des impuretés dans le réseau cristallin pour augmenter le nombre de porteurs de charges. " +
        "Dopage de type N : atomes pentavalents (5 électrons de valence) comme l'arsenic (As), le phosphore (P), le bismuth (Bi) ou l'antimoine (Sb). 4 électrons forment les liaisons covalentes, le 5e devient un électron libre. " +
        "Dopage de type P : atomes trivalents (3 électrons de valence) comme le bore (B), l'indium (In) ou le gallium (Ga). Il manque un électron pour la 4e liaison : un trou apparaît.",
      pageDebut: 16,
      pageFin: 17,
    },
    {
      cle: "jonction-pn",
      titre: "La jonction PN et la barrière de potentiel",
      chapitre: CH1,
      resume: "Zone d'appauvrissement et barrière de potentiel : environ 0,7 V pour le silicium et 0,3 V pour le germanium.",
      contenu:
        "Une jonction PN assemble une partie de silicium dopée P et une partie dopée N. C'est la base des diodes, de certains transistors et des cellules solaires. " +
        "À la formation de la jonction, les électrons libres de la région N proches de la jonction diffusent vers la région P et se recombinent avec des trous. Il se forme une zone d'appauvrissement (peu de porteurs libres) et une barrière de potentiel. " +
        "La barrière de potentiel dépend du matériau, du taux de dopage et de la température. À 25 °C elle vaut typiquement 0,7 V pour le silicium et 0,3 V pour le germanium.",
      pageDebut: 17,
      pageFin: 18,
    },

    // --- Chapitre 2 ---
    {
      cle: "diode-polarisation",
      titre: "Diode et polarisation (directe et inverse)",
      chapitre: CH2,
      resume: "La diode est une jonction PN (anode P, cathode N) : elle conduit en direct au-delà de 0,7 V et bloque en inverse.",
      contenu:
        "Une diode est une jonction PN : la région P est l'anode, la région N la cathode. Pour fonctionner, elle doit être polarisée via une résistance de protection. " +
        "Polarisation directe : P relié à la borne +, N à la borne –. La barrière se rétrécit ; quand la tension dépasse 0,7 V (Si) ou 0,3 V (Ge), un courant circule. " +
        "Polarisation inverse : la barrière s'élargit, aucun courant ne passe et la jonction se comporte comme un condensateur. Il existe toujours un courant résiduel inverse, extrêmement faible. " +
        "Si la tension inverse dépasse la tension inverse de claquage (TIC, ou PIV : Peak Inverse Voltage), un courant inverse important détériore la jonction. Seules des diodes spéciales, comme la Zener, sont conçues pour travailler en inverse.",
      pageDebut: 20,
      pageFin: 22,
    },
    {
      cle: "diode-caracteristique",
      titre: "Caractéristique courant-tension de la diode",
      chapitre: CH2,
      resume: "Courbe I(V) : courant négligeable sous le seuil, tension constante ~0,7 V en conduction, claquage en inverse.",
      contenu:
        "En polarisation directe, tant que la tension n'atteint pas 0,7 V (Si), un très faible courant traverse la jonction et la tension aux bornes de la diode suit la tension d'entrée. Au-delà, le courant devient important et la tension aux bornes de la diode reste constante à environ 0,7 V. " +
        "En polarisation inverse, seul un courant négligeable traverse la diode jusqu'à la tension de claquage, où un courant inverse important détruit la jonction. " +
        "Exemple de fiche technique : la diode 1N4004 (tensions inverses maximales, courant direct moyen, tension directe...). La température influence la caractéristique.",
      pageDebut: 22,
      pageFin: 25,
    },
    {
      cle: "diode-test",
      titre: "Tester une diode au multimètre",
      chapitre: CH2,
      resume: "En mode test diode : ~0,7 en direct et OL en inverse ; sinon la diode est ouverte ou en court-circuit.",
      contenu:
        "Pour tester une diode, on met le multimètre en mode « test diode ». En polarisation directe, l'affichage doit être proche de 0,7 V ; en polarisation inverse, il affiche « OL » (open loop). " +
        "Dans les autres cas la diode est détériorée : OL dans les deux sens = diode ouverte ; 0,00 dans les deux sens = diode en court-circuit. " +
        "Ce test permet aussi d'identifier l'anode et la cathode.",
      pageDebut: 25,
      pageFin: 26,
    },
    {
      cle: "diode-protection",
      titre: "Résistance de protection de la diode",
      chapitre: CH2,
      resume: "Une résistance en série (R_LIMIT) limite le courant direct pour ne pas détruire la diode.",
      contenu:
        "Pour limiter le courant à une valeur qui ne risque pas d'endommager la diode, on ajoute en série une résistance de protection (R_LIMIT). " +
        "Sa valeur se calcule avec la loi d'Ohm à partir de la tension de la source, de la tension aux bornes de la diode (~0,7 V) et du courant maximal admissible.",
      pageDebut: 26,
      pageFin: 26,
    },
    {
      cle: "diode-modeles",
      titre: "Modèles de la diode (idéal et pratique)",
      chapitre: CH2,
      resume: "Modèle idéal = interrupteur ; modèle pratique = interrupteur + source de 0,7 V en direct.",
      contenu:
        "Modèle idéal : la diode est un simple interrupteur, fermé en polarisation directe et ouvert en polarisation inverse. " +
        "Modèle pratique : en polarisation directe, on ajoute une source de 0,7 V qui représente la barrière de potentiel à vaincre ; en polarisation inverse, même comportement que le modèle idéal (interrupteur ouvert).",
      pageDebut: 27,
      pageFin: 27,
    },
    {
      cle: "redressement",
      titre: "Redressement simple et double alternance",
      chapitre: CH2,
      resume: "Les redresseurs à diodes transforment l'alternatif en tension d'un seul signe (simple alternance ou pont de diodes).",
      contenu:
        "Beaucoup d'appareils fonctionnent en courant continu : leur alimentation transforme la tension alternative du réseau en tension continue. Chaîne : transformateur, redresseur, filtre, régulateur, charge. " +
        "Redresseur simple alternance : une seule diode, seules les alternances positives passent. " +
        "Redresseur double alternance : pont de 4 diodes, les deux alternances sont redressées. " +
        "Grandeurs à étudier : tension crête de sortie, tension inverse de crête supportée par les diodes, tension moyenne de sortie et fréquence de la tension de sortie (le double de celle d'entrée en double alternance).",
      pageDebut: 31,
      pageFin: 33,
    },
    {
      cle: "filtrage",
      titre: "Filtrage par condensateur et taux d'ondulation (ripple)",
      chapitre: CH2,
      resume: "Un condensateur en parallèle lisse la tension redressée ; la qualité se mesure avec le ripple r = Vr(pp) / VDC.",
      contenu:
        "Les grandes variations de la tension redressée sont réduites par un lissage : un condensateur placé en parallèle avec la charge, qui se charge puis se décharge. " +
        "Pour un même condensateur, l'ondulation est plus faible en double alternance qu'en simple alternance. " +
        "Le taux d'ondulation (ripple) r = Vr(pp) / VDC mesure la qualité du filtrage : plus il est petit, meilleur est le filtre. Si r < 10 %, on peut l'approcher par r ≈ 1 / (f · RL · C). " +
        "Même après redressement et filtrage, Vout n'est pas constante, pour 3 raisons : variations de la tension d'entrée alternative, ripple, variations de la charge RL. Pour la stabiliser, on ajoute une diode Zener entre le filtrage et la charge.",
      pageDebut: 34,
      pageFin: 36,
    },
    {
      cle: "zener",
      titre: "Diode Zener et régulateur de tension",
      chapitre: CH2,
      resume: "La Zener travaille en inverse et maintient une tension Vz constante si son courant reste entre Izk et Izm.",
      contenu:
        "La diode Zener est faite pour travailler en polarisation inverse ; en direct, elle se comporte comme une diode redresseuse normale. " +
        "Traversée par un courant inverse Iz compris entre un minimum (courant de genou Izk) et un maximum (Izm), elle impose une tension Vz pratiquement constante. Ces valeurs sont données par le constructeur, ainsi que la puissance maximale Pzmax. " +
        "Dans un régulateur, le choix de la résistance de protection Rp est important : il dépend de la tension d'entrée et de Vz. Il faut aussi que la charge RL ne diminue pas trop, sinon la Zener risque d'être « étranglée » (plus assez de courant pour réguler).",
      pageDebut: 37,
      pageFin: 39,
    },
    {
      cle: "ecretage",
      titre: "Écrêtage à diodes",
      chapitre: CH2,
      resume: "Un écrêteur supprime une partie de l'amplitude d'un signal ; une source Vbias en série règle le niveau d'écrêtage.",
      contenu:
        "Une autre application courante des diodes est l'écrêtage : supprimer une partie de l'amplitude d'un signal. Avec une diode en parallèle sur la charge (et une résistance Rp), la sortie est limitée à environ +0,7 V ou –0,7 V selon le sens de la diode. " +
        "On ajuste facilement le niveau d'écrêtage en ajoutant une source de tension VBIAS en série avec la diode : la sortie est limitée à VBIAS + 0,7 V. " +
        "En retournant la diode, on obtient un circuit qui impose un niveau de tension minimum sur la charge.",
      pageDebut: 39,
      pageFin: 40,
    },
    {
      cle: "optoelectronique",
      titre: "Composants optoélectroniques (LED, 7 segments, photodiode, optocoupleur)",
      chapitre: CH2,
      resume: "LED, afficheur 7 segments, photodiode (utilisée en inverse) et optocoupleur.",
      contenu:
        "La LED (diode électroluminescente) émet de la lumière quand elle est polarisée en direct ; sa couleur dépend de la longueur d'onde émise. " +
        "L'afficheur 7 segments est formé de LED (segments A à G et point décimal), en version anode commune ou cathode commune. " +
        "La photodiode est toujours utilisée en sens inverse : elle est traversée par un petit courant inverse qui augmente avec l'intensité lumineuse. " +
        "L'optocoupleur associe une LED et un phototransistor dans un même boîtier : il transmet un signal par la lumière, en isolant électriquement les deux circuits.",
      pageDebut: 42,
      pageFin: 44,
    },
    {
      cle: "varactor",
      titre: "Diode varactor (capacité variable)",
      chapitre: CH2,
      resume: "En inverse, la varactor se comporte comme un condensateur dont la capacité diminue quand la tension augmente.",
      contenu:
        "La varactor fonctionne en polarisation inverse : la zone d'appauvrissement agit comme un diélectrique. Sa capacité vaut C = ε·S / l, où l est la largeur du diélectrique. " +
        "Quand la tension inverse augmente, la zone s'élargit et la capacité diminue. " +
        "Application : l'accord de circuits oscillants (par exemple les récepteurs satellites), dont la fréquence de résonance est fr ≈ 1 / (2π·√(L·C)).",
      pageDebut: 44,
      pageFin: 45,
    },
    {
      cle: "autres-diodes",
      titre: "Autres types de diodes (laser, Schottky, PIN, tunnel)",
      chapitre: CH2,
      resume: "Diode laser, diode Schottky (jonction métal-semi-conducteur), diode PIN et diode tunnel (résistance négative).",
      contenu:
        "La diode laser émet une lumière cohérente grâce à une jonction PN placée entre des faces réfléchissantes. " +
        "La diode Schottky utilise une jonction métal-semi-conducteur au lieu d'une jonction PN. " +
        "La diode PIN possède une région intrinsèque (non dopée) entre P et N : en inverse elle se comporte comme une capacité, en direct comme une résistance variable. " +
        "La diode tunnel présente une zone de résistance négative sur sa caractéristique.",
      pageDebut: 45,
      pageFin: 46,
    },

    // --- Chapitre 3 ---
    {
      cle: "transistor-structure",
      titre: "Structure du transistor bipolaire (NPN et PNP)",
      chapitre: CH3,
      resume: "Le transistor bipolaire a 3 régions dopées (émetteur, base, collecteur) et 2 jonctions PN ; il existe en NPN et PNP.",
      contenu:
        "Le transistor est un composant actif présent dans les processeurs, les portes logiques et les amplificateurs. Deux grandes familles : les transistors bipolaires à jonctions (plus rapides, consomment plus, plus gros) et les transistors MOS (consomment moins, plus petits, utilisés dans les gros circuits intégrés comme les mémoires et les microprocesseurs). " +
        "Le transistor bipolaire est formé de 3 régions dopées séparées par deux jonctions PN : la base, l'émetteur et le collecteur. Il existe en NPN et en PNP. " +
        "La base est très fine et faiblement dopée, l'émetteur fortement dopé, le collecteur moyennement dopé.",
      pageDebut: 47,
      pageFin: 49,
    },
    {
      cle: "transistor-test",
      titre: "Tester un transistor au multimètre",
      chapitre: CH3,
      resume: "Un transistor NPN se teste comme deux diodes : jonction base-émetteur et jonction base-collecteur.",
      contenu:
        "Pour tester un transistor NPN, on part de son schéma équivalent : deux diodes, une pour la jonction BE et une pour la jonction BC. " +
        "En mode test diode, on doit lire environ 0,7 V quand chaque jonction est polarisée en direct et OL en inverse.",
      pageDebut: 50,
      pageFin: 50,
    },
    {
      cle: "transistor-fonctionnement",
      titre: "Fonctionnement de base et courants du transistor",
      chapitre: CH3,
      resume: "Jonction BE en direct, BC en inverse : un faible courant de base IB commande un grand courant collecteur IC ; IE = IC + IB.",
      contenu:
        "Pour fonctionner, le transistor doit être polarisé : jonction base-émetteur en direct, jonction base-collecteur en inverse. " +
        "Les électrons de l'émetteur (fortement dopé) diffusent vers la base, fine et peu dopée ; quelques-uns s'y recombinent, la grande majorité traverse la jonction BC et est attirée par le collecteur : c'est l'effet transistor. " +
        "Le courant passe d'une zone de faible résistance à une zone de forte résistance (transfert de résistance : transistor). " +
        "Un faible courant de base IB commande un courant plus important allant du collecteur vers l'émetteur : le transistor est comme un interrupteur commandé par la base. " +
        "Relation des courants : IE = IC + IB ; comme IB est très petit devant IC, IE ≈ IC.",
      pageDebut: 50,
      pageFin: 52,
    },
    {
      cle: "transistor-montages",
      titre: "Montages à transistor (EC, BC, CC) et quadripôle",
      chapitre: CH3,
      resume: "Trois montages : émetteur commun, base commune, collecteur commun, caractérisés par Av, Ai, Zin et Zout.",
      contenu:
        "On peut monter le transistor de 3 façons, selon la patte commune à l'entrée et à la sortie : émetteur commun (EC), base commune (BC) et collecteur commun (CC). " +
        "Le transistor est alors vu comme un quadripôle caractérisé par 4 grandeurs : gain en tension Av = Vs/Ve, gain en courant Ai = Is/Ie, impédance d'entrée Zin = Ve/Ie et impédance de sortie Zout = Vs/Is. " +
        "Ce modèle permet de représenter le transistor avec des éléments passifs (résistances et générateurs).",
      pageDebut: 52,
      pageFin: 54,
    },
    {
      cle: "transistor-caracteristiques",
      titre: "Caractéristiques du transistor : entrée, transfert, sortie",
      chapitre: CH3,
      resume: "IB = f(VBE), IC = β·IB (gain en courant β), IC = f(VCE) : les 4 quadrants de caractéristiques.",
      contenu:
        "Il y a 4 groupes de caractéristiques, différents pour chaque configuration (EC, CC, BC). Pour le montage EC : IB = f(VBE) à VCE constante, IC = f(IB) à VCE constante, VCE = f(IC) à IB constant. " +
        "Caractéristique d'entrée IB = f(VBE) : c'est celle d'une jonction PN passante (seuil ~0,7 V). " +
        "Caractéristique de transfert IC = f(IB) : le gain en courant β = IC / IB est une constante fournie par le constructeur, donc IC = β·IB (droite passant par 0), vrai jusqu'à la saturation. " +
        "Caractéristique de sortie IC = f(VCE) : à chaque valeur de IB correspond une valeur de IC pratiquement indépendante de VCE.",
      pageDebut: 55,
      pageFin: 58,
    },
    {
      cle: "polarisation",
      titre: "Polarisation du transistor et point de fonctionnement Q",
      chapitre: CH3,
      resume: "Polariser = choisir le point de fonctionnement Q (IBQ, ICQ, VCEQ, VBEQ) grâce à des alimentations et des résistances.",
      contenu:
        "Polariser un transistor, c'est le placer dans des conditions de bon fonctionnement en choisissant son point de fonctionnement Q, c'est-à-dire les valeurs de IB, IC, IE et de VBE, VCE, VCB. " +
        "Comme IE = IC + IB et VCB = VCE – VBE, 4 grandeurs suffisent en montage EC : Q(IBQ, ICQ, VCEQ, VBEQ). " +
        "On fixe Q avec des alimentations et des résistances externes. Trois circuits de polarisation : avec deux alimentations VBB et VCC ; avec une seule alimentation VCC et une résistance de base ; avec un pont diviseur à la base (et une résistance d'émetteur). Chacun a ses avantages et inconvénients.",
      pageDebut: 59,
      pageFin: 61,
    },
    {
      cle: "droite-charge",
      titre: "Saturation, blocage et droite de charge",
      chapitre: CH3,
      resume: "Zones bloquée, active et saturée ; la droite de charge relie le point de blocage et le point de saturation.",
      contenu:
        "Le point de saturation est atteint quand le courant collecteur est maximal et devient indépendant du courant de base. " +
        "Quand VCE dépasse 0,7 V, le transistor est en zone active ; quand IB vaut 0, il est en zone de blocage. " +
        "L'équation VCE = f(IC) du circuit de polarisation donne la droite de charge, sur laquelle on place les points de saturation et de blocage. " +
        "Résumé : mode actif (VBE 0,6 à 0,7 V, JBE en direct, JBC en inverse, IC = β·IB) ; saturé (JBE et JBC en direct, IC < β·IB, VCE ≈ 0) ; bloqué (JBE en inverse, IC = 0, VCE ≈ VCC). " +
        "Limites : VCE < VCEmax (sinon claquage de la jonction BC), IC < ICmax, et puissance P = VCE·IC < Pmax (hyperbole de puissance).",
      pageDebut: 62,
      pageFin: 63,
    },
    {
      cle: "stabilisation",
      titre: "Stabilisation thermique du point Q",
      chapitre: CH3,
      resume: "La température déplace Q (β augmente) ; une résistance d'émetteur RE évite l'emballement thermique.",
      contenu:
        "Une élévation de température modifie les caractéristiques du transistor et déplace le point de fonctionnement sur la droite de charge. Stabiliser le transistor, c'est rendre Q indépendant de la température et du remplacement du transistor. " +
        "Sans stabilisation, il y a emballement thermique : β augmente avec la température, donc IC = β·IB augmente, le transistor chauffe, β augmente encore... " +
        "La technique la plus utilisée consiste à placer une résistance à l'émetteur (RE) : si IC augmente, la tension sur RE augmente, VBE diminue, IB diminue et IC est ramené vers sa valeur.",
      pageDebut: 64,
      pageFin: 65,
    },
    {
      cle: "commutation",
      titre: "Le transistor en commutation (interrupteur, portes logiques)",
      chapitre: CH3,
      resume: "En commutation, le transistor est soit saturé soit bloqué : interrupteur, inverseur, portes NOR et NAND.",
      contenu:
        "En commutation, le transistor travaille uniquement en saturé (interrupteur fermé, VCE ≈ 0) ou bloqué (interrupteur ouvert, IC = 0, VCE ≈ VCC). " +
        "Exemples : transistor comme interrupteur (commande d'une LED), comme inverseur (porte NON), et deux transistors pour réaliser une porte NOR (en parallèle) ou NAND (en série). On dresse leur table de vérité.",
      pageDebut: 66,
      pageFin: 68,
    },
    {
      cle: "amplification",
      titre: "Le transistor en amplification",
      chapitre: CH3,
      resume: "En mode actif, une petite variation à la base donne une grande variation au collecteur : gain Av, déphasage 180° en EC.",
      contenu:
        "En amplification, le transistor est en mode actif, au milieu de la droite de charge. On injecte un petit signal sinusoïdal (quelques mV) côté base : IB varie de quelques µA, IC varie et le point Q se déplace sur la droite de charge (vers la saturation quand Vin augmente, vers le blocage quand Vin diminue). " +
        "Une petite variation ΔVBE produit une grande variation ΔVCE : gain en tension Av = ΔVCE / ΔVBE ; en émetteur commun, la sortie est en opposition de phase (φ = 180°). " +
        "Si le signal d'entrée est trop grand, ou si Q est trop près de la saturation ou du blocage, il y a distorsion. " +
        "Pour un bon ampli petits signaux : bien fixer Q, injecter un faible signal à l'entrée, récupérer le signal amplifié à la sortie. " +
        "Gain en puissance : Ap = Pout / Pin = Av · Ai. Le gain dépend aussi de la résistance de charge.",
      pageDebut: 69,
      pageFin: 77,
    },
    {
      cle: "comparaison-montages",
      titre: "Comparaison des amplificateurs EC, CC et BC",
      chapitre: CH3,
      resume: "EC : gain élevé et opposition de phase ; CC : suiveur (gain 1) ; BC : gain élevé, faible impédance d'entrée.",
      contenu:
        "Émetteur commun : amplification élevée (plusieurs fois 100), signaux en opposition de phase, impédance d'entrée moyenne (quelques fois 100 Ω), impédance de sortie moyenne (quelques kΩ). " +
        "Collecteur commun : gain égal à 1 (suiveur de potentiel), forte amplification du courant, signaux en phase, impédance d'entrée moyenne (quelques kΩ), impédance de sortie faible (quelques Ω). " +
        "Base commune : amplification élevée (plusieurs fois 100), signaux en phase, impédance d'entrée faible (quelques Ω), impédance de sortie moyenne (quelques kΩ). " +
        "Dans tous les cas, il faut bien choisir le point de repos.",
      pageDebut: 74,
      pageFin: 78,
    },

    // --- Chapitre 4 ---
    {
      cle: "aop-introduction",
      titre: "L'amplificateur opérationnel : pourquoi et avantages",
      chapitre: CH4,
      resume: "L'ampli op intègre plusieurs étages sur une puce : large bande passante, gain réglable, Zin élevée, Zout faible.",
      contenu:
        "Un amplificateur multi-étages permet un gain élevé et l'adaptation des impédances, mais avec des condensateurs de couplage (on ne peut pas amplifier le DC) et des composants éloignés (dérive en température, circuit peu fiable). " +
        "L'ampli op n'a aucun condensateur de couplage (il amplifie l'AC et le DC) et tous ses composants sont sur la même puce de silicium : c'est un circuit intégré, plus fiable. " +
        "Avantages : large bande passante (du DC à une fréquence fmax), gain facilement réglable, deux entrées (inverseuse – et non inverseuse +) dont il amplifie la différence, impédance d'entrée très élevée (courants d'entrée négligeables), impédance de sortie faible. " +
        "Il élimine le bruit qui se superpose de la même façon sur ses deux entrées. Taux de réjection en mode commun : TRMC = gain en mode différentiel / gain en mode commun (souvent exprimé en dB : 20·log TRMC). " +
        "Attention : pour un ampli op, le produit Gain × Bande passante est constant.",
      pageDebut: 81,
      pageFin: 84,
    },
    {
      cle: "aop-montages",
      titre: "Les trois façons de monter un ampli op",
      chapitre: CH4,
      resume: "Boucle ouverte (comparateur), rétroaction négative (amplificateur), rétroaction positive (plus rare).",
      contenu:
        "L'ampli op peut être monté en boucle ouverte, en rétroaction négative ou en rétroaction positive (plus rarement utilisée). " +
        "En boucle ouverte, le gain est très grand (jusqu'à 200 000) et peu contrôlable : une petite tension d'entrée envoie la sortie à +Vmax ou –Vmax. Le montage est non linéaire et sert de comparateur. " +
        "En rétroaction négative, on contrôle facilement le gain en tension, la bande passante, l'impédance d'entrée et l'impédance de sortie : c'est le montage des amplificateurs.",
      pageDebut: 84,
      pageFin: 86,
    },
    {
      cle: "lm741",
      titre: "L'ampli op LM741 (brochage et caractéristiques)",
      chapitre: CH4,
      resume: "L'ampli op le plus connu : 8 broches, alimentation jusqu'à ±18 V, courant de sortie limité à environ 25 mA.",
      contenu:
        "Le LM741 est l'ampli op le plus connu. Brochage (boîtier 8 broches) : 1 et 5 offset null, 2 entrée inverseuse IN(–), 3 entrée non inverseuse IN(+), 4 VEE (–), 6 sortie, 7 VCC (+), 8 non connectée. " +
        "Caractéristiques de la fiche technique : tension d'alimentation ±18 V maximum, gain en tension en grand signal typiquement 200 V/mV, courant de court-circuit de sortie typiquement 25 mA, etc.",
      pageDebut: 86,
      pageFin: 87,
    },
    {
      cle: "aop-retroaction",
      titre: "Montages à rétroaction négative : non inverseur, suiveur, inverseur",
      chapitre: CH4,
      resume: "Règles V+ = V– et I+ = I– = 0 ; montages non inverseur, suiveur de tension (adaptateur d'impédance) et inverseur.",
      contenu:
        "Deux règles très utiles en rétroaction négative : V+ = V– (impédance d'entrée très grande) et I+ = I– = 0 (aucun courant n'entre dans l'ampli). " +
        "Amplificateur non inverseur : entrée sur V+, pont R1-R2 entre la sortie et V– ; gain A = 1 + R2/R1, sortie en phase avec l'entrée. " +
        "Suiveur de tension : sortie reliée directement à V– ; gain 1, en phase. Il impose à la sortie la tension d'entrée quelle que soit la charge : c'est un adaptateur d'impédance (par exemple derrière un diviseur de tension qui s'effondre quand on ajoute une charge). " +
        "Amplificateur inverseur : entrée sur V– via R1, R2 entre sortie et V–, V+ à la masse ; gain A = –R2/R1, sortie en opposition de phase. " +
        "Attention à la charge minimale : le 741 délivre au plus ~25 mA en sortie ; pour 6 V en sortie, la charge doit valoir au moins 6 V / 25 mA = 240 Ω.",
      pageDebut: 87,
      pageFin: 90,
    },
    {
      cle: "comparateurs",
      titre: "Comparateurs et trigger de Schmitt (boucle ouverte)",
      chapitre: CH4,
      resume: "Le comparateur simple bascule à ±Vmax ; le bruit cause des basculements parasites, d'où le comparateur à hystérésis.",
      contenu:
        "En boucle ouverte, Vout = ABO · (V+ – V–), avec ABO = 200 000 pour le 741 : la moindre différence entre V+ et V– envoie la sortie à +Vmax ou –Vmax. C'est un comparateur simple. " +
        "On peut modifier le seuil de détection (Vref) pour qu'il soit différent de 0 V, par exemple avec un pont diviseur ou une diode Zener. " +
        "Inconvénient : si l'entrée est bruitée, la sortie fait des transitions intempestives autour du seuil. " +
        "Solution : le comparateur à hystérésis (trigger de Schmitt), avec une rétroaction positive par le pont R1-R2. Seuils : VUTP = R2/(R1+R2) · (+Vout(max)) et VLTP = R2/(R1+R2) · (–Vout(max)). Hystérésis : VHYS = VUTP – VLTP. La sortie ne bascule qu'une fois le seuil haut ou bas atteint : immunité au bruit.",
      pageDebut: 91,
      pageFin: 93,
    },
  ],

  exercices: [
    // --- Diodes : exercices (1) ---
    {
      niveau: 1,
      cours: "diode-protection",
      page: 28,
      enonce:
        "Une diode est alimentée par une source de tension continue à travers une résistance de protection R_LIMIT. Quelle doit être la valeur de R_LIMIT si le courant qui traverse la diode ne peut pas dépasser Imax ? (schéma p. 28)",
    },
    {
      niveau: 1,
      cours: "diode-modeles",
      page: 28,
      enonce:
        "Pour un circuit simple (source, résistance, diode polarisée en direct), déterminez la valeur du courant I avec le modèle idéal de la diode, puis avec le modèle pratique (0,7 V). Comparez. (schéma p. 28)",
    },
    {
      niveau: 2,
      cours: "diode-polarisation",
      page: 29,
      enonce:
        "G est un générateur de tension alternative dont la valeur efficace vaut 50 V. Il alimente une résistance R en série avec une diode D. Déterminez la valeur de la tension minimale que doit pouvoir supporter la diode quand elle est polarisée en inverse. (schéma p. 29)",
    },
    {
      niveau: 3,
      cours: "diode-polarisation",
      page: 30,
      enonce:
        "G = 3000 V efficaces. Les 3 diodes du montage sont identiques ; chacune peut supporter une tension de 1000 V lorsqu'elle est polarisée en inverse. Pourront-elles supporter la tension appliquée au montage par le générateur ? Justifiez votre réponse. (schéma p. 30)",
    },
    {
      niveau: 1,
      cours: "diode-protection",
      page: 28,
      enonce:
        "Une LED est alimentée par E = 5 V à travers une résistance de protection Rp. On donne : tension de seuil de la LED Vseuil = 1,6 V et courant direct consommé par la LED ID = 20 mA. Quelle est la valeur minimale de la résistance de protection ? (schéma p. 28)",
    },
    {
      niveau: 2,
      cours: "diode-modeles",
      page: 28,
      enonce:
        "Dans les montages de la p. 28 (sources E = 10 V, E1 = 10 V et E2 = 25 V, résistances R), les diodes A, B et C sont-elles polarisées en direct ou en inverse ? Donnez pour chaque schéma l'expression (en fonction de R) du courant qui circule. Quelle est la tension à la cathode de la diode C ?",
    },
    {
      niveau: 3,
      cours: "diode-protection",
      page: 29,
      enonce:
        "G est un générateur de tension sinusoïdale de 30 V efficaces. D1 et D2 sont deux diodes au silicium (UD = 0,7 V). Elles peuvent supporter une tension inverse maximale de 20 V et une intensité directe maximale de 100 mA. a) Les diodes risquent-elles de se détériorer ? b) Quelle doit être la valeur de R pour qu'aucune ne soit endommagée ? (schéma p. 29)",
    },
    {
      niveau: 2,
      cours: "diode-polarisation",
      page: 30,
      enonce:
        "Étant donné le circuit avec E1 = 20 V, E2 = 12 V et E3 = 5 V, où les diodes D1, D2, D3 ont une cathode commune reliée à une résistance R et présentent une chute de tension de 1 V en sens passant : quelle(s) diode(s) est (sont) conductrice(s) ? Peut-on en tirer une conclusion générale pour des diodes ayant une cathode commune ? (schéma p. 30)",
    },
    {
      niveau: 2,
      cours: "diode-caracteristique",
      page: 31,
      enonce:
        "Dans le circuit de la p. 31, les 3 diodes en parallèle sont rigoureusement identiques et peuvent supporter chacune 1 A en polarisation directe. L'alimentation E et la résistance R sont telles que le courant total qui circule est de 2,4 A. Les diodes peuvent-elles convenir pour le montage ? Justifiez votre réponse.",
    },
    // --- Redressement et filtrage ---
    {
      niveau: 1,
      cours: "redressement",
      page: 32,
      enonce:
        "Redresseur simple alternance (une diode et une charge RL) : la tension crête d'entrée est de 12 V à 50 Hz. Donnez la tension crête de sortie, la tension inverse de crête de la diode, la tension moyenne de sortie et la fréquence de la tension de sortie. Dessinez ensuite les tensions d'entrée et de sortie. (schéma p. 32)",
    },
    {
      niveau: 2,
      cours: "redressement",
      page: 33,
      enonce:
        "Redresseur double alternance à pont de 4 diodes avec une charge RL : la tension crête d'entrée est de 24 V à 50 Hz. Donnez la tension crête de sortie, la tension inverse de crête des diodes, la tension moyenne de sortie et la fréquence de la tension de sortie. Dessinez ensuite les tensions d'entrée et de sortie. (schéma p. 33)",
    },
    {
      niveau: 2,
      cours: "filtrage",
      page: 36,
      enonce:
        "On souhaite réaliser une alimentation de 5 V avec un redresseur double alternance fonctionnant à 50 Hz, une résistance de charge RL = 1 kΩ et un ripple de 5 %. Donnez la valeur du condensateur de filtrage C et la tension d'entrée efficace.",
    },
    {
      niveau: 3,
      cours: "filtrage",
      page: 36,
      enonce:
        "On désire obtenir une alimentation continue de 12 V avec un ripple de 8 %. En supposant que RL = 100 Ω et que la fréquence du courant alternatif est 50 Hz, calculez la valeur du condensateur de filtrage et la tension efficace du signal alternatif d'entrée dans deux cas : a) avec un redresseur simple alternance ; b) avec un redresseur double alternance (pont de diodes).",
    },
    // --- Zener ---
    {
      niveau: 2,
      cours: "zener",
      page: 38,
      enonce:
        "Soit un régulateur à diode Zener fonctionnant à vide ; IZK et PZmax sont donnés. a) Si la résistance de protection Rp est donnée, trouvez VINmin et VINmax. b) Si la tension d'entrée VIN est donnée, trouvez RpMin et RpMax. (schéma p. 38)",
    },
    {
      niveau: 1,
      cours: "zener",
      page: 38,
      enonce:
        "Une diode Zener D est caractérisée par VZ = 15 V et PZ = 0,5 W. Elle est alimentée par E = 40 V à travers une résistance R. Déterminez la valeur minimale de R qui protège la diode de la destruction. (schéma p. 38)",
    },
    {
      niveau: 3,
      cours: "zener",
      page: 39,
      enonce:
        "Étant donné un régulateur à diode Zener avec Rp = 100 Ω, VZ = 5,1 V, IZK = 5 mA et PZmax = 1,5 W. En imaginant que la tension d'entrée E varie, calculez la plage de valeurs de E (EMIN et EMAX) que le régulateur peut stabiliser (maintenir à 5,1 V).",
    },
    // --- Écrêtage et portes à diodes : exercices (2) ---
    {
      niveau: 1,
      cours: "ecretage",
      page: 41,
      enonce:
        "Dessinez l'allure du signal de sortie VSS' dans deux cas : a) une diode D en série entre le générateur et une résistance R, le signal d'entrée G étant une sinusoïde d'amplitude 10 V ; b) une résistance R en série et une diode D en parallèle sur la sortie, avec une sinusoïde d'amplitude 5 V. (schémas p. 41)",
    },
    {
      niveau: 2,
      cours: "ecretage",
      page: 41,
      enonce:
        "Dessinez l'allure du signal de sortie VSS' : le signal d'entrée G est une sinusoïde d'amplitude 5 V et la diode D (en parallèle sur la sortie, après une résistance R) est en série avec une alimentation continue E de 3 V. (schéma p. 41)",
    },
    {
      niveau: 3,
      cours: "ecretage",
      page: 41,
      enonce:
        "Étant donné un signal vidéo composite (signal de luminance au-dessus de 0,3 V et tops de synchronisation entre 0 V et 0,3 V), proposez un circuit écrêteur à diode qui permet de séparer le signal de luminance des tops de synchronisation. (figure p. 41)",
    },
    {
      niveau: 2,
      cours: "diode-polarisation",
      page: 42,
      enonce:
        "Dressez les tables de vérité des deux circuits à diodes de la p. 42. Le signal de sortie est à chaque fois VSS' ; les entrées a et b sont des entrées digitales pouvant valoir 0 (0 V) ou 1 (5 V) et l'alimentation +V vaut 5 V.",
    },
    // --- Transistors : exercices (1) ---
    {
      niveau: 1,
      cours: "transistor-structure",
      page: 65,
      enonce:
        "Citez les différents types de transistors bipolaires, dessinez leurs symboles et précisez le rôle de la flèche. Citez ensuite les règles de fonctionnement et les relations caractérisant les transistors en polarisation normale, au blocage et à la saturation.",
    },
    {
      niveau: 3,
      cours: "polarisation",
      page: 65,
      enonce:
        "Calculez RC, RB1 et RB2 dans le circuit de polarisation par pont diviseur (UCC = 20 V) sachant que IB = 10 mA, VBE = 0,85 V, IC = 1 A et VCE = 5 V. Appliquez la règle du 1/10 : 10 % du courant dans RB1 entre dans la base, le reste passe dans RB2. (schéma p. 65)",
    },
    {
      niveau: 2,
      cours: "polarisation",
      page: 66,
      enonce:
        "Étant donné le circuit de la p. 66 (R = 10 MΩ, E = 10 V, UBE = 0,7 V) : a) calculez IC ; b) que devient VCE si RC passe à 10 kΩ, en supposant que IC ne change pas ?",
    },
    {
      niveau: 2,
      cours: "stabilisation",
      page: 66,
      enonce:
        "À l'aide d'un schéma, expliquez le principe de stabilisation thermique du transistor par résistance d'émetteur. Citez ensuite les principales limites d'utilisation d'un transistor et placez-les sur une caractéristique.",
    },
    {
      niveau: 2,
      cours: "droite-charge",
      page: 66,
      enonce:
        "Un transistor est alimenté en +12 V avec RC = 2,2 kΩ. Données : UBE = 0,7 V, UCEsat = 0,1 V, β = 250. Calculez RB pour que le transistor soit saturé. (schéma p. 66)",
    },
    {
      niveau: 1,
      cours: "amplification",
      page: 73,
      enonce:
        "On injecte un signal alternatif de 20 mW à l'entrée d'un ampli à émetteur commun de gain en tension 100 et de gain en courant 50. Que vaut la puissance à la sortie de l'ampli ?",
    },
    // --- Transistors : exercices (2) ---
    {
      niveau: 2,
      cours: "commutation",
      page: 79,
      enonce:
        "Soit un transistor en commutation (β = 200), avec VCC = +10 V, RC = 1 kΩ et une résistance de base RB. a) Que vaut VCE si Vin = 0 V ? b) Quelle doit être la valeur minimale de IB pour saturer le transistor ? c) Que vaut alors RB si Vin = 5 V (à la limite de la saturation) ? (schéma p. 79)",
    },
    {
      niveau: 3,
      cours: "amplification",
      page: 79,
      enonce:
        "On donne le montage amplificateur suivant : RB1 = 47 kΩ, RB2 = 4,7 kΩ, RC = 1 kΩ, RE = 1 kΩ, VCC = 25 V, β = 150. a) Déterminez le point de fonctionnement Q du transistor. b) Expliquez le rôle de RE et celui de C1. c) Si Vin = 50 mV à 1 kHz, dessinez l'allure du signal de sortie. d) Quel est le gain du transistor ? (schéma p. 79)",
    },
    {
      niveau: 2,
      cours: "commutation",
      page: 68,
      enonce:
        "Dressez la table de vérité du transistor utilisé comme porte NOR (p. 68, en haut) et comme porte NAND (p. 68, en bas) : deux entrées A et B, une sortie Output, alimentation Vcc.",
    },
    // --- Ampli op ---
    {
      niveau: 2,
      cours: "aop-introduction",
      page: 83,
      enonce:
        "Soit un ampli de gain 10. Que vaut Vout si Vin = 0,5 V alternatif ? Et si Vin = 4 V continu ? Pour un ampli op dont le produit Gain × BP vaut 10^8, complétez le tableau : Vin max 100 mV à 1 MHz -> Vout max = ? ; Vin max = ? à 100 kHz -> Vout max = 10 V à 100 kHz.",
    },
    {
      niveau: 1,
      cours: "aop-introduction",
      page: 84,
      enonce:
        "Un ampli op a un taux de réjection en mode commun TRMC = 10^4. Que signifie cette valeur pour l'ampli ? Combien vaut ce TRMC exprimé en dB (20·log 10^4) ?",
    },
    {
      niveau: 2,
      cours: "aop-retroaction",
      page: 87,
      enonce:
        "Comment faire passer le maximum de puissance entre un générateur (fem = 5 V, résistance interne 55 Ω) et une charge de 1 kΩ ? Calculez la puissance dans la charge : solution 1, on relie directement le générateur à la charge ; solution 2, on intercale un ampli op (suiveur) entre le générateur et la charge.",
    },
    {
      niveau: 1,
      cours: "aop-retroaction",
      page: 88,
      enonce:
        "Étudiez l'amplificateur non inverseur à ampli op (Vin sur l'entrée +, résistances R1 et R2 entre la sortie, l'entrée – et la masse) : que vaut le gain en tension A ? Que vaut le déphasage entre Vin et Vout ? Quel est l'intérêt de ce montage ?",
    },
    {
      niveau: 1,
      cours: "aop-retroaction",
      page: 89,
      enonce:
        "Étudiez le suiveur de tension à ampli op (sortie reliée directement à l'entrée –) : que vaut le gain en tension A ? Que vaut le déphasage entre Vin et Vout ? Quel est l'intérêt de ce montage ?",
    },
    {
      niveau: 1,
      cours: "aop-retroaction",
      page: 90,
      enonce:
        "Étudiez l'amplificateur inverseur à ampli op (Vin vers l'entrée – à travers R1, R2 entre la sortie et l'entrée –, entrée + à la masse) : que vaut le gain en tension A ? Que vaut le déphasage entre Vin et Vout ? Quel est l'intérêt de ce montage ?",
    },
    {
      niveau: 1,
      cours: "comparateurs",
      page: 91,
      enonce:
        "Un ampli op 741 travaille en boucle ouverte comme comparateur simple (Vout = ABO · (V+ – V–), ABO = 200 000). Quel est l'inconvénient de ce comparateur simple quand le signal d'entrée est bruité, et quelle solution utilise-t-on ?",
    },
  ],
};

// ---------------------------------------------------------------------------
// 2. Exercices supplémentaires (2 pages)
// ---------------------------------------------------------------------------

const exosSupp: DonneesDocument = {
  titre: "Électronique analogique théorie : quelques exercices supplémentaires",
  fichier: "Elo1 Exos supp.pdf",
  type: "EXERCICES",
  nbPages: 2,
  auteurs: "EPHEC",
  cours: [],
  exercices: [
    {
      niveau: 2,
      cours: "polarisation",
      page: 1,
      enonce:
        "Dans le montage suivant, VBE = 0,7 V, β = 200, VCC = 10 V, RB = 300 kΩ et RC = 1 kΩ. RC relie VCC au collecteur et RB relie le collecteur à la base ; l'émetteur est à la masse. Quel est le point de fonctionnement de ce transistor ? (schéma p. 1)",
    },
    {
      niveau: 2,
      cours: "aop-retroaction",
      page: 1,
      enonce:
        "Dans le montage suivant, Vin1 = –0,3 V et Vin2 = 0,2 V. Vin1 arrive sur l'entrée – de l'ampli op par une résistance de 2 kΩ, avec une résistance de 20 kΩ entre la sortie et l'entrée – ; Vin2 arrive sur l'entrée + par une résistance de 3 kΩ, avec 30 kΩ entre l'entrée + et la masse. Que vaut Vout ? (schéma p. 1)",
    },
    {
      niveau: 2,
      cours: "zener",
      page: 1,
      enonce:
        "Dans le montage suivant, une source de 10 V alimente, à travers une résistance de 100 Ω, une diode Zener en parallèle avec une charge RL. VZ = 5 V et PZmax = 200 mW. Quelle est la valeur maximale admissible de la résistance de charge RL ? (schéma p. 1)",
    },
    {
      niveau: 3,
      cours: "diode-modeles",
      page: 2,
      enonce:
        "Dans le montage de la p. 2 (une source de 10 V en série avec une diode au centre, deux branches latérales avec des résistances de 220 Ω et 330 Ω et une diode chacune), quelle est la valeur du courant poussé par la source ?",
    },
    {
      niveau: 3,
      cours: "comparateurs",
      page: 2,
      enonce: "Donnez le schéma d'un trigger de Schmitt avec un AOP 741 alimenté en ±15 V et avec une tension d'hystérésis de 10 V.",
    },
  ],
};

// ---------------------------------------------------------------------------
// 3. Laboratoires (70 pages) : une notion par laboratoire
// ---------------------------------------------------------------------------

const CHL = "Laboratoires d'électronique analogique";

const laboratoires: DonneesDocument = {
  titre: "Laboratoires d'électronique analogique 2024-2025",
  fichier: "Laboratoires dlectronique analogique 2024-2025.pdf",
  type: "LABORATOIRE",
  nbPages: 70,
  auteurs: "Youcef Bouterfa (EPHEC)",
  cours: [
    {
      cle: "labo-1",
      titre: "Labo 1 – Familiarisation avec le matériel du laboratoire",
      chapitre: CHL,
      resume: "Plaquette expérimentale, multimètre, générateur de fonctions et oscilloscope : mesures en AC et DC.",
      contenu:
        "Objectifs : se familiariser avec le matériel du laboratoire ; faire des mesures de base avec le multimètre digital, en particulier les différences de potentiel en AC et en DC ; utiliser le générateur de fonctions et faire des mesures de base à l'oscilloscope. " +
        "Contenu : présentation de la plaquette expérimentale et des appareils de mesure, quelques signaux et mesures expérimentales (lien entre la valeur lue au voltmètre et celle lue à l'oscilloscope, effet de l'offset du générateur), puis les mêmes mesures avec un simulateur.",
      pageDebut: 5,
      pageFin: 11,
    },
    {
      cle: "labo-2",
      titre: "Labo 2 – Diodes à semi-conducteur",
      chapitre: CHL,
      resume: "Tester une diode à l'ohmmètre, vérifier une LED et relever la caractéristique courant-tension d'une diode.",
      contenu:
        "Objectifs : tester une diode à l'aide d'un ohmmètre et identifier l'anode et la cathode ; vérifier le fonctionnement en direct et en inverse d'une diode et justifier la nécessité de la résistance de protection ; relever expérimentalement et tracer la caractéristique d'une diode. " +
        "Matériel : diode redresseuse 1N4004, LED, diode Zener, multimètre, résistances de 470 Ω et 1 kΩ, alimentation DC, tableur Excel. Préparation : consulter les fiches constructeurs des diodes.",
      pageDebut: 12,
      pageFin: 16,
    },
    {
      cle: "labo-3",
      titre: "Labo 3 – Quelques applications des diodes",
      chapitre: CHL,
      resume: "Portes logiques à diodes, circuit d'écrêtage et redresseurs de courant alternatif.",
      contenu:
        "Objectifs : câbler et tester des portes logiques à diodes (dresser la table de vérité en reliant les entrées a et b à 0 V ou 5 V) ; câbler et tester un circuit d'écrêtage à diode ; câbler et tester des redresseurs de courant alternatif à diodes. " +
        "Matériel : 4 diodes 1N4004, multimètre, résistances de 680 Ω et 10 kΩ, alimentation DC, générateur de signaux, oscilloscope.",
      pageDebut: 17,
      pageFin: 21,
    },
    {
      cle: "labo-4",
      titre: "Labo 4 – Alimentation à courant continu",
      chapitre: CHL,
      resume: "Redressement simple et double alternance avec filtrage par condensateur, puis régulateur à diode Zener.",
      contenu:
        "Objectifs : câbler et tester une alimentation continue formée d'un redresseur simple alternance et d'un condensateur de filtrage ; puis avec un redresseur double alternance ; comparer les deux ; câbler et tester un régulateur de tension à diode Zener. " +
        "Matériel : 4 diodes 1N4004, diode Zener 5,1 V, multimètre, résistances de 680 Ω et 10 kΩ, potentiomètre de 1 kΩ, condensateurs de 1 et 10 µF, alimentation DC, générateur de signaux, oscilloscope.",
      pageDebut: 22,
      pageFin: 26,
    },
    {
      cle: "labo-5",
      titre: "Labo 5 – Composants optoélectroniques",
      chapitre: CHL,
      resume: "LED, afficheur 7 segments, optocoupleur et transmission en infrarouge.",
      contenu:
        "Objectifs : tester une diode électroluminescente (LED) ; câbler et tester un afficheur à 7 segments ; câbler et tester un optocoupleur ; câbler et tester un émetteur-récepteur à infrarouge. " +
        "Matériel : LED, afficheur 7 segments à anode commune SA 39-11EWA, optocoupleur 4N25, émetteur IR SE3455, phototransistor SD3443, DipSwitch, multimètre, résistances de 220 Ω et 680 Ω, potentiomètre de 10 kΩ, alimentation DC, générateur de fonctions.",
      pageDebut: 27,
      pageFin: 30,
    },
    {
      cle: "labo-6",
      titre: "Labo 6 – Transistor bipolaire et circuits de polarisation",
      chapitre: CHL,
      resume: "Tester un transistor, le faire fonctionner en commutation, mesurer son point de fonctionnement et tracer la droite de charge.",
      contenu:
        "Objectifs : tester un transistor bipolaire à l'ohmmètre ; tester le fonctionnement d'un transistor en commutation ; polariser et mesurer le point de fonctionnement d'un transistor bipolaire ; tracer sa droite de charge. " +
        "Matériel : transistor NPN 2N2222, LED, multimètre, résistances de 330 Ω, 1 kΩ (×2), 10 kΩ et 100 kΩ, potentiomètre de 10 kΩ, alimentation DC double. Préparation : consulter la fiche constructeur du 2N2222.",
      pageDebut: 31,
      pageFin: 35,
    },
    {
      cle: "labo-7",
      titre: "Labo 7 – Amplificateurs à transistor bipolaire",
      chapitre: CHL,
      resume: "Amplificateurs à émetteur commun et à collecteur commun : câblage, mesures et comparaison.",
      contenu:
        "Objectifs : câbler et tester un amplificateur à transistor bipolaire monté en émetteur commun ; puis en collecteur commun ; comparer et distinguer les deux types d'amplificateurs (intérêt du collecteur commun). " +
        "Matériel : transistor NPN 2N2222, multimètre, résistances de 220 Ω, 100 Ω et 1 kΩ (×2), potentiomètre de 10 kΩ, trois condensateurs de 100 µF, alimentation DC, oscilloscope, générateur de signaux.",
      pageDebut: 36,
      pageFin: 40,
    },
    {
      cle: "labo-8",
      titre: "Labo 8 – Amplificateurs à ampli opérationnel",
      chapitre: CHL,
      resume: "Brochage du LM741, amplificateur inverseur, non inverseur et suiveur de tension.",
      contenu:
        "Objectifs : câbler et tester un amplificateur inverseur à ampli opérationnel ; câbler et tester un amplificateur non inverseur ; étudier le suiveur de tension ; comparer les montages inverseur et non inverseur. " +
        "Matériel : ampli op LM741, multimètre, résistances de 1 kΩ, 4,7 kΩ et 10 kΩ, alimentation DC double, oscilloscope, générateur de signaux. Préparation : consulter la fiche constructeur du LM741 (valeurs limites).",
      pageDebut: 41,
      pageFin: 45,
    },
    {
      cle: "labo-9",
      titre: "Labo 9 – Comparateurs à ampli opérationnel",
      chapitre: CHL,
      resume: "Comparateur simple, conversion d'un signal TTL en NRZ et comparateur à hystérésis (insensibilité au bruit).",
      contenu:
        "Objectifs : câbler et tester un comparateur simple à ampli op (détection de passage par un niveau donné) et son application, convertir un signal TTL (0 V ; +5 V) en signal NRZ (–5 V ; +5 V) ; câbler et tester un comparateur à hystérésis et montrer son insensibilité au bruit. " +
        "Matériel : ampli op LM741 alimenté en ±15 V, multimètre, deux résistances de 10 kΩ, un potentiomètre de 10 kΩ, alimentation DC double, oscilloscope, générateur de signaux.",
      pageDebut: 46,
      pageFin: 49,
    },
    {
      cle: "labo-annexe",
      titre: "Annexe des labos – fiches techniques des composants",
      chapitre: CHL,
      resume: "Fiches techniques : diode redresseuse, Zener, LED, afficheur 7 segments, 4N25, SE3455, SD3443, 2N2222, LM741.",
      contenu:
        "Fiches techniques des composants utilisés en laboratoire : exemple de diode redresseuse, diode Zener, LED, afficheur 7 segments, optocoupleur 4N25, photodiode SE3455, phototransistor SD3443, transistor bipolaire 2N2222 et amplificateur opérationnel LM741.",
      pageDebut: 50,
      pageFin: 70,
    },
  ],
  exercices: [],
};

export const documents: DonneesDocument[] = [coursTheorie, exosSupp, laboratoires];
