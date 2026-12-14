import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SchemaCircuitData } from "../src/lib/circuits/types.js";
import { signerJwt } from "../src/lib/jwt.js";
import {
  DUREE_LIEN_ATELIER_SECONDES,
  creerJetonAtelier,
  verifierJetonAtelier,
} from "../src/routes/circuits.js";
import { prismaMock, resetPrismaMock } from "./mocks/db.js";
import {
  AUTH,
  AUTH_SERVICE,
  SECRET_JWT,
  TOKEN_ETUDIANT,
  authEtudiant,
  creerApp,
  type App,
} from "./helpers.js";

vi.mock("../src/db.js", async () => ({ prisma: (await import("./mocks/db.js")).prismaMock }));

const SCHEMA_INITIAL: SchemaCircuitData = {
  composants: [
    { id: "V1", type: "source_ac", x: 1, y: 3, rotation: 0 },
    { id: "D1", type: "diode", x: 4, y: 2, rotation: 0 },
    { id: "R1", type: "resistor", x: 6, y: 3, rotation: 90, valeur: "1k" },
    { id: "G1", type: "gnd", x: 1, y: 6, rotation: 0 },
  ],
  fils: [],
};

const SCHEMA_SOLUTION: SchemaCircuitData = {
  composants: [
    { id: "V1", type: "source_ac", x: 1, y: 3, rotation: 0 },
    { id: "D1", type: "diode", x: 4, y: 2, rotation: 0 },
    { id: "R1", type: "resistor", x: 6, y: 3, rotation: 90, valeur: "1k" },
    { id: "G1", type: "gnd", x: 1, y: 6, rotation: 0 },
  ],
  fils: [
    { id: "w1", points: [{ x: 1, y: 2 }, { x: 3, y: 2 }] },
    { id: "w2", points: [{ x: 5, y: 2 }, { x: 6, y: 2 }] },
    { id: "w3", points: [{ x: 1, y: 4 }, { x: 6, y: 4 }] },
    { id: "w4", points: [{ x: 1, y: 4 }, { x: 1, y: 6 }] },
  ],
};

const CIRCUIT_EN_BASE = {
  id: 1,
  exerciceId: 10,
  typeCircuit: "redressement",
  schemaInitial: SCHEMA_INITIAL,
  schemaSolution: SCHEMA_SOLUTION,
  composantsAutorises: ["source_ac", "diode", "resistor", "gnd"],
  exercice: {
    id: 10,
    enonce: "Réaliser un redressement mono-alternance avec une diode.",
    matiere: { nom: "Électronique analogique" },
    cours: { titre: "Chapitre 2 : Les diodes" },
  },
};

describe("routes de l'atelier électronique", () => {
  let app: App;
  beforeAll(async () => {
    app = await creerApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => {
    resetPrismaMock();
  });

  describe("contrôle d'accès sur les routes protégées", () => {
    it("renvoie 401 sans jeton sur les routes protégées", async () => {
      const r1 = await app.inject({ method: "GET", url: "/circuits" });
      expect(r1.statusCode).toBe(401);

      const r2 = await app.inject({
        method: "POST",
        url: "/etudiants/alice/circuits/10/lien",
      });
      expect(r2.statusCode).toBe(401);

      const r3 = await app.inject({
        method: "PUT",
        url: "/circuits/10",
        headers: { authorization: `Bearer ${TOKEN_ETUDIANT}` },
      });
      expect(r3.statusCode).toBe(401);

      const r4 = await app.inject({ method: "POST", url: "/circuits/10/lien-prof" });
      expect(r4.statusCode).toBe(401);
    });

    it("refuse (403) PUT /circuits/:idExercice et POST /circuits/:idExercice/lien-prof à un étudiant", async () => {
      const rPut = await app.inject({
        method: "PUT",
        url: "/circuits/10",
        headers: AUTH,
        payload: {
          type_circuit: "redressement",
          schema_initial: SCHEMA_INITIAL,
          schema_solution: SCHEMA_SOLUTION,
          composants_autorises: ["diode"],
        },
      });
      expect(rPut.statusCode).toBe(403);

      const rProf = await app.inject({
        method: "POST",
        url: "/circuits/10/lien-prof",
        headers: AUTH,
      });
      expect(rProf.statusCode).toBe(403);
    });

    it("refuse (403) à un étudiant de générer un lien pour un autre étudiant et au jeton service d'ouvrir la route étudiant", async () => {
      const rAutre = await app.inject({
        method: "POST",
        url: "/etudiants/bob/circuits/10/lien",
        headers: AUTH,
      });
      expect(rAutre.statusCode).toBe(403);

      const rService = await app.inject({
        method: "POST",
        url: "/etudiants/alice/circuits/10/lien",
        headers: AUTH_SERVICE,
      });
      expect(rService.statusCode).toBe(403);
    });
  });

  describe("GET /circuits", () => {
    it("liste les schémas existants", async () => {
      prismaMock.schemaCircuit.findMany.mockResolvedValue([CIRCUIT_EN_BASE]);

      const r = await app.inject({ method: "GET", url: "/circuits", headers: AUTH });
      expect(r.statusCode).toBe(200);
      expect(r.json()).toEqual([
        {
          id: 1,
          exercice_id: 10,
          titre: "Chapitre 2 : Les diodes",
          matiere: "Électronique analogique",
          type_circuit: "redressement",
        },
      ]);
    });
  });

  describe("PUT /circuits/:idExercice", () => {
    it("renvoie 400 si le payload est invalide (Zod)", async () => {
      const r = await app.inject({
        method: "PUT",
        url: "/circuits/10",
        headers: AUTH_SERVICE,
        payload: { type_circuit: "", composants_autorises: [] },
      });
      expect(r.statusCode).toBe(400);
      expect(prismaMock.schemaCircuit.upsert).not.toHaveBeenCalled();
    });

    it("renvoie 404 si l'exercice n'existe pas", async () => {
      prismaMock.exercice.findUnique.mockResolvedValue(null);

      const r = await app.inject({
        method: "PUT",
        url: "/circuits/999",
        headers: AUTH_SERVICE,
        payload: {
          type_circuit: "redressement",
          schema_initial: SCHEMA_INITIAL,
          schema_solution: SCHEMA_SOLUTION,
          composants_autorises: ["source_ac", "diode", "resistor", "gnd"],
        },
      });
      expect(r.statusCode).toBe(404);
      expect(prismaMock.schemaCircuit.upsert).not.toHaveBeenCalled();
    });

    it("crée ou met à jour (upsert) le schéma quand le payload et l'exercice sont valides", async () => {
      prismaMock.exercice.findUnique.mockResolvedValue({ id: 10 });
      prismaMock.schemaCircuit.upsert.mockResolvedValue(CIRCUIT_EN_BASE);

      const r = await app.inject({
        method: "PUT",
        url: "/circuits/10",
        headers: AUTH_SERVICE,
        payload: {
          type_circuit: "redressement",
          schema_initial: SCHEMA_INITIAL,
          schema_solution: SCHEMA_SOLUTION,
          composants_autorises: ["source_ac", "diode", "resistor", "gnd"],
        },
      });
      expect(r.statusCode).toBe(200);
      expect(prismaMock.schemaCircuit.upsert).toHaveBeenCalledTimes(1);
      expect(r.json().exercice_id).toBe(10);
      expect(r.json().type_circuit).toBe("redressement");
    });
  });

  describe("génération des liens signés", () => {
    it("génère un lien signé étudiant (200) et renvoie 404 si le circuit n'existe pas", async () => {
      prismaMock.schemaCircuit.findUnique.mockResolvedValueOnce(null);
      const r404 = await app.inject({
        method: "POST",
        url: "/etudiants/alice/circuits/10/lien",
        headers: AUTH,
      });
      expect(r404.statusCode).toBe(404);

      prismaMock.schemaCircuit.findUnique.mockResolvedValueOnce({ id: 1 });
      const r200 = await app.inject({
        method: "POST",
        url: "/etudiants/alice/circuits/10/lien",
        headers: authEtudiant("alice"),
      });
      expect(r200.statusCode).toBe(200);
      const corps = r200.json();
      expect(corps.url).toMatch(/^https?:\/\/.+\/ui\/circuit\.html\?token=/);
      expect(new URL(corps.url).pathname).toBe("/ui/circuit.html");
      expect(new URL(corps.url).searchParams.get("token")).toBe(corps.token);
      expect(corps.expire_dans_secondes).toBe(DUREE_LIEN_ATELIER_SECONDES);
      const claims = verifierJetonAtelier(corps.token, SECRET_JWT);
      expect(claims).toMatchObject({ mode: "etudiant", etudiantId: "alice", exerciceId: 10 });
    });

    it("génère un lien signé prof (200) avec le jeton service", async () => {
      prismaMock.schemaCircuit.findUnique.mockResolvedValue({ id: 1 });
      const r = await app.inject({
        method: "POST",
        url: "/circuits/10/lien-prof",
        headers: AUTH_SERVICE,
      });
      expect(r.statusCode).toBe(200);
      const corps = r.json();
      expect(corps.url).toMatch(/^https?:\/\/.+\/ui\/circuit\.html\?token=/);
      expect(new URL(corps.url).pathname).toBe("/ui/circuit.html");
      expect(new URL(corps.url).searchParams.get("token")).toBe(corps.token);
      const claims = verifierJetonAtelier(corps.token, SECRET_JWT);
      expect(claims).toMatchObject({ mode: "prof", exerciceId: 10 });
    });
  });

  describe("GET /atelier/circuit", () => {
    it("renvoie 401 si le token est absent, invalide, altéré, expiré ou est un JWT d'identité", async () => {
      const valide = creerJetonAtelier({ mode: "etudiant", etudiantId: "alice", exerciceId: 10 }, SECRET_JWT);
      const [h, , s] = valide.split(".");
      const payloadAltere = Buffer.from(
        JSON.stringify({ mode: "prof", exerciceId: 10, iat: 1, exp: Math.floor(Date.now() / 1000) + 600 }),
      ).toString("base64url");
      const altere = `${h}.${payloadAltere}.${s}`;
      const expire = creerJetonAtelier({ mode: "etudiant", etudiantId: "alice", exerciceId: 10 }, SECRET_JWT, -10);
      const jwtIdentite = signerJwt({ sub: "alice" }, SECRET_JWT);

      for (const url of [
        "/atelier/circuit",
        "/atelier/circuit?token=invalide",
        `/atelier/circuit?token=${altere}`,
        `/atelier/circuit?token=${expire}`,
        `/atelier/circuit?token=${jwtIdentite}`,
      ]) {
        const r = await app.inject({ method: "GET", url });
        expect(r.statusCode).toBe(401);
      }
      expect(prismaMock.schemaCircuit.findUnique).not.toHaveBeenCalled();
    });

    it("renvoie 200 en mode étudiant sans JAMAIS exposer schema_solution", async () => {
      prismaMock.schemaCircuit.findUnique.mockResolvedValue(CIRCUIT_EN_BASE);
      const token = creerJetonAtelier({ mode: "etudiant", etudiantId: "alice", exerciceId: 10 }, SECRET_JWT);

      const r = await app.inject({
        method: "GET",
        url: `/atelier/circuit?token=${token}`,
      });
      expect(r.statusCode).toBe(200);
      const corps = r.json();
      expect(corps.mode).toBe("etudiant");
      expect(corps.exercice.id).toBe(10);
      expect(corps.schema_initial).toEqual(SCHEMA_INITIAL);
      expect(corps.schema_solution).toBeUndefined();
      expect("schema_solution" in corps).toBe(false);
    });

    it("accepte aussi l'en-tête x-atelier-token et inclut schema_solution en mode prof", async () => {
      prismaMock.schemaCircuit.findUnique.mockResolvedValue(CIRCUIT_EN_BASE);
      const tokenProf = creerJetonAtelier({ mode: "prof", exerciceId: 10 }, SECRET_JWT);

      const r = await app.inject({
        method: "GET",
        url: "/atelier/circuit",
        headers: { "x-atelier-token": tokenProf },
      });
      expect(r.statusCode).toBe(200);
      const corps = r.json();
      expect(corps.mode).toBe("prof");
      expect(corps.schema_solution).toEqual(SCHEMA_SOLUTION);
    });
  });

  describe("POST /atelier/circuit/verifier", () => {
    it("valide un circuit correct et enregistre le résultat en mode étudiant", async () => {
      prismaMock.schemaCircuit.findUnique.mockResolvedValue({ schemaSolution: SCHEMA_SOLUTION });
      prismaMock.etudiant.upsert.mockResolvedValue({ id: 1, openwebuiId: "alice" });
      prismaMock.resultat.create.mockResolvedValue({ id: 42 });

      const token = creerJetonAtelier({ mode: "etudiant", etudiantId: "alice", exerciceId: 10 }, SECRET_JWT);
      const r = await app.inject({
        method: "POST",
        url: "/atelier/circuit/verifier",
        headers: { "x-atelier-token": token },
        payload: { schema: SCHEMA_SOLUTION },
      });

      expect(r.statusCode).toBe(200);
      const corps = r.json();
      expect(corps.valide).toBe(true);
      expect(corps.score).toBe(100);
      expect(prismaMock.etudiant.upsert).toHaveBeenCalledWith({
        where: { openwebuiId: "alice" },
        update: {},
        create: { openwebuiId: "alice" },
      });
      expect(prismaMock.resultat.create).toHaveBeenCalledWith({
        data: {
          etudiantId: 1,
          exerciceId: 10,
          reussi: true,
          score: 100,
        },
      });
    });

    it("renvoie valide: false avec diagnostics quand la diode est inversée", async () => {
      prismaMock.schemaCircuit.findUnique.mockResolvedValue({ schemaSolution: SCHEMA_SOLUTION });
      prismaMock.etudiant.upsert.mockResolvedValue({ id: 1, openwebuiId: "alice" });
      prismaMock.resultat.create.mockResolvedValue({ id: 43 });

      const diodeInversee: SchemaCircuitData = {
        ...SCHEMA_SOLUTION,
        composants: SCHEMA_SOLUTION.composants.map((c) =>
          c.id === "D1" ? { ...c, rotation: 180 as const } : c,
        ),
      };

      const token = creerJetonAtelier({ mode: "etudiant", etudiantId: "alice", exerciceId: 10 }, SECRET_JWT);
      const r = await app.inject({
        method: "POST",
        url: "/atelier/circuit/verifier",
        headers: { "x-atelier-token": token },
        payload: { schema: diodeInversee },
      });

      expect(r.statusCode).toBe(200);
      const corps = r.json();
      expect(corps.valide).toBe(false);
      expect(corps.diagnostics.length).toBeGreaterThan(0);
      expect(corps.diagnostics.some((d: { code: string }) => d.code === "POLARITE_INVERSEE")).toBe(true);
      expect(prismaMock.resultat.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ reussi: false }),
        }),
      );
    });

    it("n'enregistre pas de résultat en base en mode prof", async () => {
      prismaMock.schemaCircuit.findUnique.mockResolvedValue({ schemaSolution: SCHEMA_SOLUTION });
      const tokenProf = creerJetonAtelier({ mode: "prof", exerciceId: 10 }, SECRET_JWT);

      const r = await app.inject({
        method: "POST",
        url: `/atelier/circuit/verifier?token=${tokenProf}`,
        payload: { schema: SCHEMA_SOLUTION },
      });
      expect(r.statusCode).toBe(200);
      expect(r.json().valide).toBe(true);
      expect(prismaMock.resultat.create).not.toHaveBeenCalled();
    });
  });

  describe("PUT /atelier/circuit/solution", () => {
    it("renvoie 403 avec un token étudiant", async () => {
      const token = creerJetonAtelier({ mode: "etudiant", etudiantId: "alice", exerciceId: 10 }, SECRET_JWT);
      const r = await app.inject({
        method: "PUT",
        url: "/atelier/circuit/solution",
        headers: { "x-atelier-token": token },
        payload: {
          schema_initial: SCHEMA_INITIAL,
          schema_solution: SCHEMA_SOLUTION,
          composants_autorises: ["source_ac", "diode", "resistor", "gnd"],
        },
      });
      expect(r.statusCode).toBe(403);
      expect(prismaMock.schemaCircuit.update).not.toHaveBeenCalled();
    });

    it("met à jour le schéma en base avec un token prof (200)", async () => {
      prismaMock.schemaCircuit.findUnique.mockResolvedValue({ id: 1 });
      prismaMock.schemaCircuit.update.mockResolvedValue(CIRCUIT_EN_BASE);
      prismaMock.exercice.update.mockResolvedValue({ id: 10 });

      const tokenProf = creerJetonAtelier({ mode: "prof", exerciceId: 10 }, SECRET_JWT);
      const r = await app.inject({
        method: "PUT",
        url: "/atelier/circuit/solution",
        headers: { "x-atelier-token": tokenProf },
        payload: {
          type_circuit: "redressement",
          enonce: "Nouvel énoncé pédagogique",
          schema_initial: SCHEMA_INITIAL,
          schema_solution: SCHEMA_SOLUTION,
          composants_autorises: ["source_ac", "diode", "resistor", "gnd"],
        },
      });
      expect(r.statusCode).toBe(200);
      expect(r.json()).toEqual({ ok: true });
      expect(prismaMock.schemaCircuit.update).toHaveBeenCalledTimes(1);
      expect(prismaMock.exercice.update).toHaveBeenCalledWith({
        where: { id: 10 },
        data: { enonce: "Nouvel énoncé pédagogique" },
      });
    });
  });

  describe("fichiers statiques UI (/ui/)", () => {
    it("sert GET /ui/circuit.html en text/html (200) et les modules JS", async () => {
      const rHtml = await app.inject({ method: "GET", url: "/ui/circuit.html" });
      expect(rHtml.statusCode).toBe(200);
      expect(rHtml.headers["content-type"]).toContain("text/html");
      expect(rHtml.body).toContain("Atelier Électronique");

      const rJs = await app.inject({ method: "GET", url: "/ui/js/main.js" });
      expect(rJs.statusCode).toBe(200);
    });
  });
});
