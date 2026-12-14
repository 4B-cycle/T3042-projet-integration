import type { OpenAPIV3 } from "openapi-types";

/**
 * Documentation OpenAPI 3.0 des routes, affichée par Swagger UI sur /docs.
 *
 * Ce document est écrit À LA MAIN : il ne se met pas à jour tout seul. Quand tu modifies une
 * route (champ ajouté, code de réponse changé...), pense à modifier ce fichier aussi.
 * Il doit rester cohérent avec les schémas Zod de src/lib/schemas.ts.
 */

// ---------- Morceaux réutilisés ----------

const jsonErreur = {
  "application/json": { schema: { $ref: "#/components/schemas/Erreur" } },
};

const ref = (nom: string): OpenAPIV3.ReferenceObject => ({
  $ref: `#/components/schemas/${nom}`,
});
const paramRef = (nom: string): OpenAPIV3.ReferenceObject => ({
  $ref: `#/components/parameters/${nom}`,
});
const repRef = (nom: string): OpenAPIV3.ReferenceObject => ({
  $ref: `#/components/responses/${nom}`,
});

// ---------- Document ----------

export const openapiDocument: OpenAPIV3.Document = {
  openapi: "3.0.3",
  info: {
    title: "API Backend – Agent IA de tutorat",
    version: "0.1.0",
    description: [
      "Backend du projet d'agent IA de tutorat (EPIC 13 et 17).",
      "",
      "Ces routes sont appelées par le **serveur MCP**, pas directement par les étudiants.",
      "",
      "**Authentification** : toutes les routes (sauf `/health`) exigent `Authorization: Bearer <jeton>`.",
      "Il existe deux jetons :",
      "- **BACKEND_TOKEN** (appels faits au nom d'un étudiant) + l'en-tête `X-OpenWebUI-User-Jwt`, le JWT signé",
      "  par Open WebUI qui prouve l'identité. L'`{id}` de l'URL doit être celui du JWT, sinon **403**.",
      "- **BACKEND_SERVICE_TOKEN** (boucle automatique du MCP) : seulement `/agendas` et les rappels.",
      "",
      "Dans Swagger UI, clique sur **Authorize**. Pour fabriquer un JWT de test : `npm run jwt -- <id>`.",
      "",
      "**Identifiant étudiant** : `{id}` est l'identifiant Open WebUI de l'utilisateur (le `sub` du JWT).",
      "",
      "**Dates** : format `AAAA-MM-JJ HH:MM`, heure locale, **sans fuseau horaire**.",
    ].join("\n"),
  },
  servers: [{ url: "/", description: "Serveur courant" }],
  tags: [
    { name: "Système", description: "Vérification du serveur" },
    {
      name: "Rappels",
      description: "Rappels manuels et événements Moodle importés",
    },
    {
      name: "Agenda",
      description: "Connexion du calendrier Moodle et du canal ntfy",
    },
    { name: "Exercices", description: "Banque d'exercices" },
    { name: "Examens", description: "Examens blancs et exercices associés" },
    {
      name: "Difficultés",
      description: "Notions mal maîtrisées par l'étudiant",
    },
    { name: "Cours", description: "Recherche dans les cours" },
    {
      name: "Progression",
      description: "Résultats d'exercices et bilan, privés à chaque étudiant",
    },
    {
      name: "Circuits",
      description: "Atelier de schémas électroniques (ELO1)",
    },
  ],
  // Les DEUX éléments dans le même objet = les deux sont exigés (jeton ET JWT d'identité).
  security: [{ bearerAuth: [], openWebUiJwt: [] }],

  paths: {
    // ----- Système -----
    "/health": {
      get: {
        tags: ["Système"],
        summary: "Vérifier que le serveur tourne",
        description:
          "Route publique (sans jeton), utile pour Docker ou la supervision.",
        security: [],
        responses: {
          "200": {
            description: "Le serveur répond",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { status: { type: "string", example: "ok" } },
                },
              },
            },
          },
        },
      },
    },

    // ----- Rappels -----
    "/etudiants/{id}/rappels": {
      parameters: [paramRef("EtudiantId")],
      get: {
        tags: ["Rappels"],
        summary: "Lister les rappels d'un étudiant",
        description:
          "Renvoie les rappels triés par date croissante. Un étudiant inconnu donne une liste vide (rien n'est créé).",
        responses: {
          "200": {
            description: "Liste des rappels",
            content: {
              "application/json": {
                schema: { type: "array", items: ref("Rappel") },
              },
            },
          },
          "401": repRef("NonAutorise"),
          "400": repRef("Invalide"),
        },
      },
      post: {
        tags: ["Rappels"],
        summary: "Créer un rappel",
        description:
          "Crée un rappel. L'étudiant est créé automatiquement s'il n'existe pas encore. " +
          "Si `uid_externe` est fourni et déjà importé pour cet étudiant, la réponse est 409.",
        requestBody: {
          required: true,
          content: { "application/json": { schema: ref("RappelCreation") } },
        },
        responses: {
          "201": {
            description: "Rappel créé",
            content: { "application/json": { schema: ref("Rappel") } },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
          "409": {
            description:
              "Un rappel avec ce `uid_externe` existe déjà pour cet étudiant",
            content: jsonErreur,
          },
        },
      },
    },

    "/etudiants/{id}/rappels/{idRappel}": {
      parameters: [paramRef("EtudiantId"), paramRef("RappelId")],
      patch: {
        tags: ["Rappels"],
        summary: "Modifier un rappel (partiellement)",
        description:
          "Seuls les champs envoyés sont modifiés. `palier_notifie: null` remet le palier à zéro. " +
          "Un rappel qui n'appartient pas à cet étudiant donne un 404.",
        requestBody: {
          required: true,
          content: {
            "application/json": { schema: ref("RappelModification") },
          },
        },
        responses: {
          "200": {
            description: "Rappel modifié",
            content: { "application/json": { schema: ref("Rappel") } },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
          "404": repRef("Introuvable"),
        },
      },
      delete: {
        tags: ["Rappels"],
        summary: "Supprimer un rappel",
        description:
          "Un rappel qui n'appartient pas à cet étudiant donne un 404.",
        responses: {
          "204": { description: "Rappel supprimé (pas de contenu)" },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
          "404": repRef("Introuvable"),
        },
      },
    },

    // ----- Agenda -----
    "/etudiants/{id}/agenda": {
      parameters: [paramRef("EtudiantId")],
      get: {
        tags: ["Agenda"],
        summary: "Lire l'agenda connecté d'un étudiant",
        description:
          "Renvoie 404 si l'étudiant n'a pas encore connecté Moodle : le MCP s'appuie sur ce code.\n\n" +
          "⚠️ La réponse contient des secrets (jeton Moodle dans l'URL, sujet ntfy).",
        responses: {
          "200": {
            description: "Agenda connecté",
            content: { "application/json": { schema: ref("Agenda") } },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
          "404": repRef("Introuvable"),
        },
      },
      put: {
        tags: ["Agenda"],
        summary: "Connecter ou remplacer l'agenda",
        description:
          "Crée l'agenda ou remplace celui qui existe. L'URL doit être en `https` sur l'hôte autorisé " +
          "(`moodle.ephec.be` par défaut), sinon 400.",
        requestBody: {
          required: true,
          content: { "application/json": { schema: ref("AgendaEcriture") } },
        },
        responses: {
          "200": {
            description: "Agenda enregistré",
            content: { "application/json": { schema: ref("Agenda") } },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
        },
      },
    },

    "/agendas": {
      get: {
        tags: ["Agenda"],
        summary: "Lister les agendas de tous les étudiants",
        description:
          "Utilisé par la boucle de synchronisation du MCP.\n\n" +
          "**Réservée au jeton service** (BACKEND_SERVICE_TOKEN) : un étudiant reçoit 403.\n\n" +
          "⚠️ Expose les secrets de **tous** les étudiants : ne jamais rendre cette route accessible hors du réseau interne.",
        security: [{ serviceAuth: [] }],
        responses: {
          "403": repRef("Interdit"),
          "200": {
            description: "Liste des agendas",
            content: {
              "application/json": {
                schema: { type: "array", items: ref("Agenda") },
              },
            },
          },
          "401": repRef("NonAutorise"),
        },
      },
    },

    // ----- Exercices -----
    "/etudiants/{id}/exercices": {
      parameters: [paramRef("EtudiantId")],
      get: {
        tags: ["Exercices"],
        summary: "Lister des exercices d'une matière",
        description:
          "`matiere` est obligatoire : nom (même partiel, sans tenir compte des accents ni de la casse) ou code (ex. ELO1). Sans `niveau`, tri du plus facile au plus difficile. " +
          "Maximum 20 résultats. La personnalisation selon les difficultés de l'étudiant n'est pas encore implémentée.",
        parameters: [
          {
            name: "matiere",
            in: "query",
            required: true,
            description: "Matière recherchée",
            schema: { type: "string", minLength: 1, maxLength: 100 },
            example: "réseau",
          },
          {
            name: "niveau",
            in: "query",
            required: false,
            description: "Niveau de difficulté (1 = facile, 3 = difficile)",
            schema: { type: "integer", minimum: 1, maximum: 3 },
          },
        ],
        responses: {
          "200": {
            description: "Liste d'exercices (éventuellement vide)",
            content: {
              "application/json": {
                schema: { type: "array", items: ref("Exercice") },
              },
            },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
        },
      },
    },

    // ----- Examens -----
    "/examens": {
      get: {
        tags: ["Examens"],
        summary: "Lister tous les examens",
        description: "Renvoie les examens triés par date prévue croissante.",
        responses: {
          "200": {
            description: "Liste des examens",
            content: {
              "application/json": {
                schema: { type: "array", items: ref("Examen") },
              },
            },
          },
          "401": repRef("NonAutorise"),
          "403": repRef("Interdit"),
        },
      },
    },
    "/examens/{idExamen}": {
      parameters: [
        {
          name: "idExamen",
          in: "path",
          required: true,
          description: "Identifiant de l'examen",
          schema: { type: "integer", minimum: 1 },
          example: 1,
        },
      ],
      get: {
        tags: ["Examens"],
        summary: "Lire le détail d'un examen et ses exercices",
        responses: {
          "200": {
            description: "Détail de l'examen avec ses exercices",
            content: { "application/json": { schema: ref("ExamenDetail") } },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
          "403": repRef("Interdit"),
          "404": repRef("Introuvable"),
        },
      },
    },

    // ----- Difficultés -----
    "/etudiants/{id}/difficultes": {
      parameters: [paramRef("EtudiantId")],
      get: {
        tags: ["Difficultés"],
        summary: "Lister les difficultés d'un étudiant",
        description: "Un étudiant inconnu donne une liste vide.",
        responses: {
          "200": {
            description: "Liste des difficultés",
            content: {
              "application/json": {
                schema: { type: "array", items: ref("Difficulte") },
              },
            },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
        },
      },
      post: {
        tags: ["Difficultés"],
        summary: "Enregistrer une difficulté",
        description:
          "Sans doublon : si la même difficulté (matière + notion) existe déjà, elle n'est pas recréée " +
          "et la réponse est la même. L'étudiant est créé automatiquement s'il n'existe pas.",
        requestBody: {
          required: true,
          content: { "application/json": { schema: ref("Difficulte") } },
        },
        responses: {
          "201": {
            description: "Difficulté enregistrée",
            content: { "application/json": { schema: ref("Difficulte") } },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
        },
      },
    },

    // ----- Progression -----
    "/etudiants/{id}/resultats": {
      parameters: [paramRef("EtudiantId")],
      post: {
        tags: ["Progression"],
        summary: "Enregistrer le résultat d'une tentative d'exercice",
        description:
          "Ajoute une ligne à l'historique de l'étudiant. L'étudiant est créé automatiquement s'il n'existe pas encore.",
        requestBody: {
          required: true,
          content: { "application/json": { schema: ref("ResultatCreation") } },
        },
        responses: {
          "201": {
            description: "Résultat enregistré",
            content: { "application/json": { schema: ref("Resultat") } },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
          "403": repRef("Interdit"),
          "404": repRef("Introuvable"),
        },
      },
    },

    "/etudiants/{id}/progression": {
      parameters: [paramRef("EtudiantId")],
      get: {
        tags: ["Progression"],
        summary: "Bilan de progression par matière",
        description:
          "Un étudiant sans résultat obtient `total_tentatives: 0` et une liste vide (rien n'est créé).",
        responses: {
          "200": {
            description: "Bilan",
            content: { "application/json": { schema: ref("Progression") } },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
          "403": repRef("Interdit"),
        },
      },
    },

    "/etudiants/{id}/chapitres": {
      parameters: [paramRef("EtudiantId")],
      get: {
        tags: ["Progression"],
        summary: "Progression chapitre par chapitre (pourcentage de maîtrise)",
        description:
          "Un chapitre est un cours ; ses exercices lui sont rattachés (`exercice.cours_id`). Pour chaque chapitre : " +
          "pourcentage de maîtrise, statut, détail par niveau et un carré par exercice. Seul le dernier résultat de chaque " +
          "exercice compte ; un exercice pas encore fait vaut 0 ; le niveau sert de poids. Un étudiant sans résultat " +
          "obtient 0 % partout (rien n'est créé).",
        responses: {
          "200": {
            description: "Progression de l'étudiant",
            content: { "application/json": { schema: ref("Chapitres") } },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
          "403": repRef("Interdit"),
        },
      },
    },

    "/etudiants/{id}/dashboard/lien": {
      parameters: [paramRef("EtudiantId")],
      post: {
        tags: ["Progression"],
        summary: "Fabriquer le lien vers le dashboard visuel",
        description:
          "Renvoie une adresse signée, valable 15 minutes et liée à cet étudiant seul. L'adresse de base vient de " +
          "`DASHBOARD_URL_PUBLIQUE` (ce que le navigateur de l'étudiant doit pouvoir atteindre).",
        responses: {
          "201": {
            description: "Lien créé",
            content: { "application/json": { schema: ref("LienDashboard") } },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
          "403": repRef("Interdit"),
        },
      },
    },

    "/dashboard": {
      get: {
        tags: ["Progression"],
        summary: "Page du dashboard (HTML)",
        description:
          "Route publique : pas d'en-têtes d'authentification, l'accès se fait avec le lien signé fabriqué par " +
          "`POST /etudiants/{id}/dashboard/lien`. Page sans JavaScript, servie avec une politique de sécurité stricte.",
        security: [],
        parameters: [
          {
            name: "t",
            in: "query",
            required: true,
            description:
              "Jeton signé contenu dans le lien (valable 15 minutes)",
            schema: { type: "string", minLength: 1, maxLength: 2000 },
          },
        ],
        responses: {
          "200": {
            description: "Page HTML du dashboard",
            content: { "text/html": { schema: { type: "string" } } },
          },
          "401": {
            description: "Lien invalide ou expiré (page HTML d'explication)",
            content: { "text/html": { schema: { type: "string" } } },
          },
        },
      },
    },

    // ----- Cours -----
    "/cours": {
      get: {
        tags: ["Cours"],
        summary: "Rechercher des cours",
        description:
          "Chaque mot de `recherche` doit apparaître dans le titre ou le résumé (insensible à la casse). " +
          "Les deux paramètres sont facultatifs. Maximum 20 résultats.",
        parameters: [
          {
            name: "recherche",
            in: "query",
            required: false,
            description: "Mots à chercher dans le titre ou le résumé",
            schema: { type: "string", maxLength: 200 },
            example: "modèle OSI",
          },
          {
            name: "matiere",
            in: "query",
            required: false,
            description: "Filtrer sur une matière",
            schema: { type: "string", maxLength: 100 },
            example: "réseau",
          },
        ],
        responses: {
          "200": {
            description: "Liste de cours (éventuellement vide)",
            content: {
              "application/json": {
                schema: { type: "array", items: ref("Cours") },
              },
            },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
        },
      },
    },

    // ----- Circuits -----
    "/circuits": {
      get: {
        tags: ["Circuits"],
        summary: "Lister les exercices de circuits",
        description: "Accessible avec le jeton étudiant ou le jeton service.",
        security: [{ bearerAuth: [], openWebUiJwt: [] }, { serviceAuth: [] }],
        responses: {
          "200": {
            description: "Liste des exercices de circuits",
            content: {
              "application/json": {
                schema: { type: "array", items: ref("CircuitResume") },
              },
            },
          },
          "401": repRef("NonAutorise"),
        },
      },
    },
    "/circuits/{idExercice}": {
      parameters: [paramRef("ExerciceId")],
      put: {
        tags: ["Circuits"],
        summary: "Créer ou mettre à jour un schéma de circuit",
        description:
          "Réservée au jeton service (`BACKEND_SERVICE_TOKEN`). Un étudiant reçoit 403.",
        security: [{ serviceAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": { schema: ref("SchemaCircuitEcriture") },
          },
        },
        responses: {
          "200": {
            description: "Schéma créé ou mis à jour",
            content: {
              "application/json": { schema: ref("SchemaCircuitDetail") },
            },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
          "403": repRef("Interdit"),
          "404": repRef("Introuvable"),
        },
      },
    },
    "/etudiants/{id}/circuits/{idExercice}/lien": {
      parameters: [paramRef("EtudiantId"), paramRef("ExerciceId")],
      post: {
        tags: ["Circuits"],
        summary: "Fabriquer le lien d'atelier pour un étudiant",
        description:
          "Renvoie une URL signée (mode étudiant) valable 30 minutes.",
        responses: {
          "200": {
            description: "Lien créé",
            content: { "application/json": { schema: ref("LienAtelier") } },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
          "403": repRef("Interdit"),
          "404": repRef("Introuvable"),
        },
      },
    },
    "/circuits/{idExercice}/lien-prof": {
      parameters: [paramRef("ExerciceId")],
      post: {
        tags: ["Circuits"],
        summary: "Fabriquer le lien d'atelier en mode professeur",
        description:
          "Renvoie une URL signée (mode prof) valable 30 minutes. Réservée au jeton service.",
        security: [{ serviceAuth: [] }],
        responses: {
          "200": {
            description: "Lien créé",
            content: { "application/json": { schema: ref("LienAtelier") } },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
          "403": repRef("Interdit"),
          "404": repRef("Introuvable"),
        },
      },
    },
    "/atelier/circuit": {
      get: {
        tags: ["Circuits"],
        summary: "Charger les données d'un atelier de circuit",
        description:
          "Route publique protégée par le jeton d'atelier (`?token=` ou en-tête `x-atelier-token`). " +
          "`schema_solution` n'est inclus qu'en mode `prof`.",
        security: [],
        parameters: [
          paramRef("AtelierTokenQuery"),
          paramRef("AtelierTokenHeader"),
        ],
        responses: {
          "200": {
            description: "Données de l'exercice et du schéma",
            content: { "application/json": { schema: ref("AtelierCircuit") } },
          },
          "401": repRef("NonAutorise"),
          "404": repRef("Introuvable"),
        },
      },
    },
    "/atelier/circuit/verifier": {
      post: {
        tags: ["Circuits"],
        summary: "Vérifier un schéma de circuit",
        description:
          "Route publique protégée par le jeton d'atelier. Compare la topologie à la solution " +
          "et enregistre le résultat si le jeton est en mode `etudiant`.",
        security: [],
        parameters: [
          paramRef("AtelierTokenQuery"),
          paramRef("AtelierTokenHeader"),
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["schema"],
                properties: { schema: ref("SchemaCircuitData") },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Résultat de la vérification topologique",
            content: {
              "application/json": { schema: ref("ResultatVerificationCircuit") },
            },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
          "404": repRef("Introuvable"),
        },
      },
    },
    "/atelier/circuit/solution": {
      put: {
        tags: ["Circuits"],
        summary: "Enregistrer la solution d'un circuit (mode professeur)",
        description:
          "Route publique protégée par un jeton d'atelier en mode `prof` (403 en mode `etudiant`).",
        security: [],
        parameters: [
          paramRef("AtelierTokenQuery"),
          paramRef("AtelierTokenHeader"),
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": { schema: ref("SolutionModification") },
          },
        },
        responses: {
          "200": {
            description: "Solution mise à jour",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["ok"],
                  properties: { ok: { type: "boolean", example: true } },
                },
              },
            },
          },
          "400": repRef("Invalide"),
          "401": repRef("NonAutorise"),
          "403": repRef("Interdit"),
          "404": repRef("Introuvable"),
        },
      },
    },
  },

  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        description:
          "Jeton « étudiant » partagé avec le MCP (variable BACKEND_TOKEN).",
      },
      openWebUiJwt: {
        type: "apiKey",
        in: "header",
        name: "X-OpenWebUI-User-Jwt",
        description:
          "JWT d'identité signé (HS256) par Open WebUI. Son champ `sub` doit être égal à l'`{id}` de l'URL. " +
          "En test : `npm run jwt -- <id>`.",
      },
      serviceAuth: {
        type: "http",
        scheme: "bearer",
        description:
          "Jeton « service » de la boucle automatique du MCP (variable BACKEND_SERVICE_TOKEN).",
      },
    },

    parameters: {
      EtudiantId: {
        name: "id",
        in: "path",
        required: true,
        description:
          "Identifiant Open WebUI de l'étudiant (lettres, chiffres, _ et - uniquement)",
        schema: {
          type: "string",
          minLength: 1,
          maxLength: 100,
          pattern: "^[A-Za-z0-9_-]+$",
        },
        example: "1",
      },
      RappelId: {
        name: "idRappel",
        in: "path",
        required: true,
        description: "Identifiant du rappel",
        schema: { type: "integer", minimum: 1 },
        example: 12,
      },
      ExerciceId: {
        name: "idExercice",
        in: "path",
        required: true,
        description: "Identifiant de l'exercice",
        schema: { type: "integer", minimum: 1 },
        example: 51,
      },
      AtelierTokenQuery: {
        name: "token",
        in: "query",
        required: false,
        description:
          "Jeton signé d'atelier (valable 30 minutes), alternatif à l'en-tête `x-atelier-token`",
        schema: { type: "string", minLength: 1, maxLength: 2000 },
      },
      AtelierTokenHeader: {
        name: "x-atelier-token",
        in: "header",
        required: false,
        description: "Jeton signé d'atelier, alternatif au paramètre `token`",
        schema: { type: "string", minLength: 1, maxLength: 2000 },
      },
    },

    responses: {
      Interdit: {
        description:
          "Accès refusé : cette route ou les données de cet étudiant ne sont pas accessibles avec cette identité",
        content: {
          "application/json": {
            schema: ref("Erreur"),
            example: { error: "Accès refusé" },
          },
        },
      },
      NonAutorise: {
        description:
          "Jeton absent ou incorrect, ou JWT d'identité manquant, invalide ou expiré",
        content: {
          "application/json": {
            schema: ref("Erreur"),
            example: { error: "Non autorisé" },
          },
        },
      },
      Invalide: {
        description:
          "Données invalides (format, longueur, valeur hors plage...)",
        content: { "application/json": { schema: ref("ErreurValidation") } },
      },
      Introuvable: {
        description: "Élément introuvable (ou appartenant à un autre étudiant)",
        content: {
          "application/json": {
            schema: ref("Erreur"),
            example: { error: "Rappel introuvable" },
          },
        },
      },
    },

    schemas: {
      LienDashboard: {
        type: "object",
        required: ["url", "expire_a", "valable_secondes"],
        properties: {
          url: {
            type: "string",
            example: "http://192.168.1.20:8001/dashboard?t=eyJhbGciOi...",
          },
          expire_a: { type: "string", format: "date-time" },
          valable_secondes: { type: "integer", example: 900 },
        },
      },
      CaseExercice: {
        type: "object",
        required: ["exercice_id", "niveau", "etat", "tentatives", "score"],
        properties: {
          exercice_id: { type: "integer" },
          niveau: {
            type: "integer",
            description: "1 (facile) à 3 (difficile)",
          },
          etat: {
            type: "string",
            enum: ["reussi", "a_retravailler", "pas_fait"],
          },
          tentatives: { type: "integer" },
          score: { type: "integer", nullable: true },
        },
      },
      Chapitre: {
        type: "object",
        required: [
          "cours_id",
          "titre",
          "matiere",
          "maitrise",
          "statut",
          "exercices_total",
          "exercices_tentes",
          "exercices_reussis",
          "tentatives",
          "derniere_activite",
          "par_niveau",
          "cases",
        ],
        properties: {
          cours_id: {
            type: "integer",
            nullable: true,
            description: "null = « Exercices généraux » d'une matière",
          },
          titre: { type: "string", example: "Le modèle OSI" },
          matiere: { type: "string", example: "réseau" },
          maitrise: {
            type: "integer",
            nullable: true,
            minimum: 0,
            maximum: 100,
            description: "null si le chapitre n'a aucun exercice",
          },
          statut: {
            type: "string",
            enum: [
              "sans_exercice",
              "pas_commence",
              "a_travailler",
              "en_progres",
              "acquis",
            ],
          },
          exercices_total: { type: "integer" },
          exercices_tentes: { type: "integer" },
          exercices_reussis: { type: "integer" },
          tentatives: { type: "integer" },
          derniere_activite: {
            type: "string",
            format: "date-time",
            nullable: true,
          },
          par_niveau: {
            type: "array",
            items: {
              type: "object",
              required: ["niveau", "total", "reussis"],
              properties: {
                niveau: { type: "integer" },
                total: { type: "integer" },
                reussis: { type: "integer" },
              },
            },
          },
          cases: { type: "array", items: ref("CaseExercice") },
        },
      },
      Chapitres: {
        type: "object",
        required: [
          "genere_le",
          "maitrise_globale",
          "chapitres_total",
          "chapitres_acquis",
          "exercices_total",
          "exercices_tentes",
          "exercices_reussis",
          "tentatives",
          "matieres",
        ],
        properties: {
          genere_le: { type: "string", format: "date-time" },
          maitrise_globale: {
            type: "integer",
            nullable: true,
            minimum: 0,
            maximum: 100,
          },
          chapitres_total: {
            type: "integer",
            description: "Chapitres qui ont au moins un exercice",
          },
          chapitres_acquis: { type: "integer" },
          exercices_total: { type: "integer" },
          exercices_tentes: { type: "integer" },
          exercices_reussis: { type: "integer" },
          tentatives: { type: "integer" },
          matieres: {
            type: "array",
            items: {
              type: "object",
              required: ["matiere", "maitrise", "chapitres"],
              properties: {
                matiere: { type: "string" },
                maitrise: { type: "integer", nullable: true },
                chapitres: { type: "array", items: ref("Chapitre") },
              },
            },
          },
        },
      },
      Erreur: {
        type: "object",
        required: ["error"],
        properties: { error: { type: "string" } },
      },
      ErreurValidation: {
        type: "object",
        required: ["error", "details"],
        properties: {
          error: { type: "string", example: "Données invalides" },
          details: {
            type: "array",
            description: "Liste des problèmes détectés par Zod",
            items: { type: "object", additionalProperties: true },
          },
        },
      },

      Rappel: {
        type: "object",
        required: [
          "id",
          "titre",
          "date_heure",
          "uid_externe",
          "palier_notifie",
        ],
        properties: {
          id: { type: "integer", example: 12 },
          titre: { type: "string", example: "Examen de réseau" },
          date_heure: {
            type: "string",
            description: "Heure locale sans fuseau, format AAAA-MM-JJ HH:MM",
            pattern: "^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}$",
            example: "2026-11-05 14:00",
          },
          uid_externe: {
            type: "string",
            nullable: true,
            description:
              "Identifiant de l'événement Moodle ; null pour un rappel manuel",
          },
          palier_notifie: {
            type: "integer",
            nullable: true,
            description:
              "Dernier palier de notification envoyé, en heures (72, 24, 2) ; null si aucun",
            example: 24,
          },
        },
      },
      RappelCreation: {
        type: "object",
        required: ["titre", "date_heure"],
        properties: {
          titre: {
            type: "string",
            minLength: 1,
            maxLength: 200,
            example: "Réviser le chapitre 3",
          },
          date_heure: {
            type: "string",
            description:
              "AAAA-MM-JJ HH:MM (le format ISO avec T est accepté ; pas de fuseau ni de Z)",
            example: "2026-11-05 14:00",
          },
          uid_externe: {
            type: "string",
            nullable: true,
            minLength: 1,
            maxLength: 500,
          },
        },
      },
      RappelModification: {
        type: "object",
        description: "Tous les champs sont facultatifs",
        properties: {
          titre: { type: "string", minLength: 1, maxLength: 200 },
          date_heure: { type: "string", example: "2026-11-06 09:30" },
          palier_notifie: { type: "integer", nullable: true, minimum: 0 },
        },
      },

      Agenda: {
        type: "object",
        required: ["etudiant_id", "url_ical", "sujet_ntfy"],
        properties: {
          etudiant_id: { type: "string", example: "1" },
          url_ical: {
            type: "string",
            format: "uri",
            description: "Contient un jeton Moodle personnel (secret)",
          },
          sujet_ntfy: { type: "string", description: "Sujet ntfy (secret)" },
        },
      },
      AgendaEcriture: {
        type: "object",
        required: ["url_ical", "sujet_ntfy"],
        properties: {
          url_ical: {
            type: "string",
            format: "uri",
            maxLength: 2000,
            description:
              "https uniquement, sur l'hôte autorisé (AGENDA_HOTE_AUTORISE)",
            example:
              "https://moodle.ephec.be/calendar/export_execute.php?userid=0&authtoken=xxxx",
          },
          sujet_ntfy: {
            type: "string",
            minLength: 8,
            maxLength: 100,
            pattern: "^[A-Za-z0-9_-]+$",
            example: "tutorat-a1b2c3d4",
          },
        },
      },

      Exercice: {
        type: "object",
        required: ["id", "matiere", "niveau", "enonce"],
        properties: {
          id: { type: "integer", example: 3 },
          matiere: { type: "string", example: "réseau" },
          niveau: { type: "integer", minimum: 1, maximum: 3, example: 2 },
          enonce: {
            type: "string",
            example:
              "Calcule le masque correspondant à /26 et le nombre d'hôtes utilisables.",
          },
          source: {
            type: "string",
            nullable: true,
            description:
              "PDF et page d'où vient l'énoncé (null si saisi à la main)",
            example: "Electronique 1 Cours v2.6.pdf, p. 38",
          },
        },
      },

      Examen: {
        type: "object",
        required: ["id", "titre", "matiere", "date_prevue"],
        properties: {
          id: { type: "integer", example: 1 },
          titre: { type: "string", example: "Examen blanc – Électronique" },
          matiere: { type: "string", example: "Électronique analogique" },
          date_prevue: {
            type: "string",
            nullable: true,
            example: "2026-12-15 14:00",
          },
        },
      },
      ExamenDetail: {
        allOf: [
          ref("Examen"),
          {
            type: "object",
            required: ["exercices"],
            properties: {
              exercices: {
                type: "array",
                items: {
                  type: "object",
                  required: ["id", "niveau", "enonce"],
                  properties: {
                    id: { type: "integer", example: 10 },
                    niveau: {
                      type: "integer",
                      minimum: 1,
                      maximum: 3,
                      example: 2,
                    },
                    enonce: {
                      type: "string",
                      example: "Énoncé de l'exercice...",
                    },
                  },
                },
              },
            },
          },
        ],
      },

      Difficulte: {
        type: "object",
        required: ["matiere", "notion"],
        properties: {
          matiere: {
            type: "string",
            minLength: 1,
            maxLength: 100,
            example: "réseau",
          },
          notion: {
            type: "string",
            minLength: 1,
            maxLength: 200,
            example: "calcul de masques de sous-réseau",
          },
        },
      },

      ResultatCreation: {
        type: "object",
        required: ["exercice_id", "reussi"],
        properties: {
          exercice_id: { type: "integer", minimum: 1, example: 3 },
          reussi: { type: "boolean", example: true },
          score: {
            type: "integer",
            nullable: true,
            minimum: 0,
            maximum: 100,
            example: 80,
          },
        },
      },
      Resultat: {
        type: "object",
        required: ["id", "exercice_id", "reussi", "score"],
        properties: {
          id: { type: "integer", example: 7 },
          exercice_id: { type: "integer", example: 3 },
          reussi: { type: "boolean", example: true },
          score: { type: "integer", nullable: true, example: 80 },
        },
      },
      Progression: {
        type: "object",
        required: ["total_tentatives", "par_matiere"],
        properties: {
          total_tentatives: { type: "integer", example: 12 },
          par_matiere: {
            type: "array",
            items: {
              type: "object",
              required: [
                "matiere",
                "tentatives",
                "reussies",
                "taux_reussite",
                "derniere_tentative",
              ],
              properties: {
                matiere: { type: "string", example: "réseau" },
                tentatives: { type: "integer", example: 8 },
                reussies: { type: "integer", example: 6 },
                taux_reussite: {
                  type: "integer",
                  description: "Pourcentage arrondi",
                  example: 75,
                },
                derniere_tentative: { type: "string", format: "date-time" },
              },
            },
          },
        },
      },

      Cours: {
        type: "object",
        required: ["id", "titre", "matiere", "resume"],
        properties: {
          id: { type: "integer", example: 1 },
          titre: { type: "string", example: "Le modèle OSI" },
          matiere: { type: "string", example: "réseau" },
          resume: {
            type: "string",
            example: "Les 7 couches du modèle OSI et le rôle de chacune.",
          },
          chapitre: {
            type: "string",
            nullable: true,
            example: "Chapitre 2 : les diodes et leurs applications",
          },
          source: {
            type: "string",
            nullable: true,
            description:
              "PDF et pages d'où vient la notion (null si saisie à la main)",
            example: "Electronique 1 Cours v2.6.pdf, p. 37-39",
          },
        },
      },

      TypeComposant: {
        type: "string",
        enum: [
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
        ],
      },
      SchemaCircuitData: {
        type: "object",
        required: ["composants", "fils"],
        properties: {
          composants: {
            type: "array",
            items: {
              type: "object",
              required: ["id", "type", "x", "y", "rotation"],
              properties: {
                id: { type: "string", example: "R1" },
                type: ref("TypeComposant"),
                x: { type: "number", example: 6 },
                y: { type: "number", example: 4 },
                rotation: { type: "integer", enum: [0, 90, 180, 270] },
                valeur: { type: "string", example: "10k" },
                label: { type: "string", example: "R1" },
              },
            },
          },
          fils: {
            type: "array",
            items: {
              type: "object",
              required: ["id", "points"],
              properties: {
                id: { type: "string", example: "w1" },
                points: {
                  type: "array",
                  minItems: 2,
                  items: {
                    type: "object",
                    required: ["x", "y"],
                    properties: {
                      x: { type: "number" },
                      y: { type: "number" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      CircuitResume: {
        type: "object",
        required: ["id", "exercice_id", "titre", "matiere", "type_circuit"],
        properties: {
          id: { type: "integer", example: 1 },
          exercice_id: { type: "integer", example: 51 },
          titre: { type: "string", example: "Filtre passe-bas RC" },
          matiere: { type: "string", example: "Électronique" },
          type_circuit: { type: "string", example: "filtre_rc" },
        },
      },
      SchemaCircuitEcriture: {
        type: "object",
        required: [
          "type_circuit",
          "schema_initial",
          "schema_solution",
          "composants_autorises",
        ],
        properties: {
          type_circuit: {
            type: "string",
            minLength: 1,
            maxLength: 100,
            example: "filtre_rc",
          },
          schema_initial: ref("SchemaCircuitData"),
          schema_solution: ref("SchemaCircuitData"),
          composants_autorises: {
            type: "array",
            minItems: 1,
            items: ref("TypeComposant"),
          },
        },
      },
      SchemaCircuitDetail: {
        type: "object",
        required: [
          "id",
          "exercice_id",
          "type_circuit",
          "schema_initial",
          "schema_solution",
          "composants_autorises",
        ],
        properties: {
          id: { type: "integer", example: 1 },
          exercice_id: { type: "integer", example: 51 },
          type_circuit: { type: "string", example: "filtre_rc" },
          schema_initial: ref("SchemaCircuitData"),
          schema_solution: ref("SchemaCircuitData"),
          composants_autorises: {
            type: "array",
            items: ref("TypeComposant"),
          },
        },
      },
      LienAtelier: {
        type: "object",
        required: ["url", "token", "expire_dans_secondes"],
        properties: {
          url: {
            type: "string",
            example: "http://192.168.1.20:8001/ui/circuit.html?token=eyJhbGciOi...",
          },
          token: { type: "string" },
          expire_dans_secondes: { type: "integer", example: 1800 },
        },
      },
      AtelierCircuit: {
        type: "object",
        required: [
          "mode",
          "exercice",
          "type_circuit",
          "schema_initial",
          "composants_autorises",
        ],
        properties: {
          mode: { type: "string", enum: ["etudiant", "prof"] },
          exercice: {
            type: "object",
            required: ["id", "titre", "enonce", "matiere"],
            properties: {
              id: { type: "integer", example: 51 },
              titre: { type: "string", example: "Filtre passe-bas RC" },
              enonce: { type: "string" },
              matiere: { type: "string", example: "Électronique" },
            },
          },
          type_circuit: { type: "string", example: "filtre_rc" },
          schema_initial: ref("SchemaCircuitData"),
          composants_autorises: {
            type: "array",
            items: ref("TypeComposant"),
          },
          schema_solution: ref("SchemaCircuitData"),
        },
      },
      ResultatVerificationCircuit: {
        type: "object",
        required: ["valide", "score", "diagnostics"],
        properties: {
          valide: { type: "boolean", example: true },
          score: { type: "integer", minimum: 0, maximum: 100, example: 100 },
          diagnostics: {
            type: "array",
            items: {
              type: "object",
              required: ["code", "severite", "message"],
              properties: {
                code: { type: "string", example: "CIRCUIT_VALIDE" },
                severite: {
                  type: "string",
                  enum: ["erreur", "avertissement", "info"],
                },
                message: { type: "string" },
                composantIds: {
                  type: "array",
                  items: { type: "string" },
                },
              },
            },
          },
        },
      },
      SolutionModification: {
        type: "object",
        required: [
          "schema_initial",
          "schema_solution",
          "composants_autorises",
        ],
        properties: {
          type_circuit: { type: "string", minLength: 1, maxLength: 100 },
          enonce: { type: "string", minLength: 1, maxLength: 2000 },
          schema_initial: ref("SchemaCircuitData"),
          schema_solution: ref("SchemaCircuitData"),
          composants_autorises: {
            type: "array",
            minItems: 1,
            items: ref("TypeComposant"),
          },
        },
      },
    },
  },
};
