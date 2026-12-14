import { createHmac, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { evaluerCircuit } from "../lib/circuits/evaluator.js";
import {
  type ClaimsAtelier,
  atelierTokenQuery,
  claimsAtelierSchema,
  etudiantCircuitParams,
  idExerciceParams,
  modifierSolutionBody,
  schemaCircuitDataSchema,
  upsertSchemaCircuitBody,
  verifierCircuitBody,
} from "../lib/circuits/schemas.js";
import { assurerEtudiant } from "../lib/etudiants.js";

export const DUREE_LIEN_ATELIER_SECONDES = 30 * 60;

const base64url = (donnees: Buffer | string) => Buffer.from(donnees).toString("base64url");

const cleAtelier = (secret: string) =>
  createHmac("sha256", secret).update("atelier-circuit-v1").digest("hex");

type PayloadJetonAtelier =
  | { mode: "etudiant"; etudiantId: string; exerciceId: number }
  | { mode: "prof"; exerciceId: number };

export function creerJetonAtelier(
  payload: PayloadJetonAtelier,
  secret: string,
  dureeSecondes = DUREE_LIEN_ATELIER_SECONDES,
  maintenantMs = Date.now(),
): string {
  const iat = Math.floor(maintenantMs / 1000);
  const entete = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const contenu = base64url(JSON.stringify({ ...payload, iat, exp: iat + dureeSecondes }));
  const signature = createHmac("sha256", cleAtelier(secret))
    .update(`${entete}.${contenu}`)
    .digest("base64url");
  return `${entete}.${contenu}.${signature}`;
}

export function verifierJetonAtelier(
  jeton: string,
  secret: string,
  maintenantMs = Date.now(),
): ClaimsAtelier | null {
  const morceaux = jeton.split(".");
  if (morceaux.length !== 3) return null;
  const [entete, contenu, signature] = morceaux as [string, string, string];

  try {
    const enteteJson = JSON.parse(Buffer.from(entete, "base64url").toString("utf8")) as {
      alg?: unknown;
    };
    if (enteteJson.alg !== "HS256") return null;

    const attendue = createHmac("sha256", cleAtelier(secret))
      .update(`${entete}.${contenu}`)
      .digest();
    const recue = Buffer.from(signature, "base64url");
    if (recue.length !== attendue.length || !timingSafeEqual(recue, attendue)) return null;

    const brut = JSON.parse(Buffer.from(contenu, "base64url").toString("utf8")) as unknown;
    const parse = claimsAtelierSchema.safeParse(brut);
    if (!parse.success) return null;
    if (parse.data.exp * 1000 <= maintenantMs) return null;
    return parse.data;
  } catch {
    return null;
  }
}

function extraireClaimsAtelier(req: FastifyRequest): ClaimsAtelier | null {
  const query = atelierTokenQuery.safeParse(req.query);
  const tokenQuery = query.success ? query.data.token : undefined;
  const tokenHeader = req.headers["x-atelier-token"];
  const jeton =
    tokenQuery ?? (typeof tokenHeader === "string" && tokenHeader.length > 0 ? tokenHeader : null);
  if (!jeton) return null;
  return verifierJetonAtelier(jeton, config.OPENWEBUI_JWT_SECRET);
}

function titreExercice(exercice: { id: number; cours?: { titre: string } | null }): string {
  return exercice.cours?.titre ?? `Exercice #${exercice.id}`;
}

export async function circuitsRoutes(app: FastifyInstance) {
  app.get("/circuits", async () => {
    const circuits = await prisma.schemaCircuit.findMany({
      include: {
        exercice: {
          select: {
            id: true,
            matiere: { select: { nom: true } },
            cours: { select: { titre: true } },
          },
        },
      },
      orderBy: { id: "asc" },
    });

    return circuits.map((c) => ({
      id: c.id,
      exercice_id: c.exerciceId,
      titre: titreExercice(c.exercice),
      matiere: c.exercice.matiere.nom,
      type_circuit: c.typeCircuit,
    }));
  });

  app.put("/circuits/:idExercice", async (req, reply) => {
    if (req.identite?.type !== "service") {
      return reply.code(403).send({ error: "Accès refusé" });
    }

    const { idExercice } = idExerciceParams.parse(req.params);
    const corps = upsertSchemaCircuitBody.parse(req.body);

    const exercice = await prisma.exercice.findUnique({
      where: { id: idExercice },
      select: { id: true },
    });
    if (!exercice) {
      return reply.code(404).send({ error: "Exercice introuvable" });
    }

    const schemaInitialJson = corps.schema_initial as unknown as Prisma.InputJsonValue;
    const schemaSolutionJson = corps.schema_solution as unknown as Prisma.InputJsonValue;
    const composantsAutorisesJson =
      corps.composants_autorises as unknown as Prisma.InputJsonValue;

    const circuit = await prisma.schemaCircuit.upsert({
      where: { exerciceId: idExercice },
      create: {
        exerciceId: idExercice,
        typeCircuit: corps.type_circuit,
        schemaInitial: schemaInitialJson,
        schemaSolution: schemaSolutionJson,
        composantsAutorises: composantsAutorisesJson,
      },
      update: {
        typeCircuit: corps.type_circuit,
        schemaInitial: schemaInitialJson,
        schemaSolution: schemaSolutionJson,
        composantsAutorises: composantsAutorisesJson,
      },
    });

    return reply.code(200).send({
      id: circuit.id,
      exercice_id: circuit.exerciceId,
      type_circuit: circuit.typeCircuit,
      schema_initial: circuit.schemaInitial,
      schema_solution: circuit.schemaSolution,
      composants_autorises: circuit.composantsAutorises,
    });
  });

  app.post("/etudiants/:id/circuits/:idExercice/lien", async (req, reply) => {
    const { id, idExercice } = etudiantCircuitParams.parse(req.params);

    const circuit = await prisma.schemaCircuit.findUnique({
      where: { exerciceId: idExercice },
      select: { id: true },
    });
    if (!circuit) {
      return reply.code(404).send({ error: "Schéma de circuit introuvable pour cet exercice" });
    }

    const token = creerJetonAtelier(
      { mode: "etudiant", etudiantId: id, exerciceId: idExercice },
      config.OPENWEBUI_JWT_SECRET,
      DUREE_LIEN_ATELIER_SECONDES,
    );
    const base = (config.DASHBOARD_URL_PUBLIQUE ?? `http://localhost:${config.PORT}`).replace(/\/+$/, "");

    return reply.code(200).send({
      url: `${base}/ui/circuit.html?token=${token}`,
      token,
      expire_dans_secondes: DUREE_LIEN_ATELIER_SECONDES,
    });
  });

  app.post("/circuits/:idExercice/lien-prof", async (req, reply) => {
    if (req.identite?.type !== "service") {
      return reply.code(403).send({ error: "Accès refusé" });
    }

    const { idExercice } = idExerciceParams.parse(req.params);

    const circuit = await prisma.schemaCircuit.findUnique({
      where: { exerciceId: idExercice },
      select: { id: true },
    });
    if (!circuit) {
      return reply.code(404).send({ error: "Schéma de circuit introuvable pour cet exercice" });
    }

    const token = creerJetonAtelier(
      { mode: "prof", exerciceId: idExercice },
      config.OPENWEBUI_JWT_SECRET,
      DUREE_LIEN_ATELIER_SECONDES,
    );
    const base = (config.DASHBOARD_URL_PUBLIQUE ?? `http://localhost:${config.PORT}`).replace(/\/+$/, "");

    return reply.code(200).send({
      url: `${base}/ui/circuit.html?token=${token}`,
      token,
      expire_dans_secondes: DUREE_LIEN_ATELIER_SECONDES,
    });
  });
}

export async function circuitsPublicRoutes(app: FastifyInstance) {
  app.get("/atelier/circuit", async (req, reply) => {
    reply.header("cache-control", "no-store");
    const claims = extraireClaimsAtelier(req);
    if (!claims) {
      return reply.code(401).send({ error: "Jeton d'atelier manquant, invalide ou expiré" });
    }

    const circuit = await prisma.schemaCircuit.findUnique({
      where: { exerciceId: claims.exerciceId },
      include: {
        exercice: {
          select: {
            id: true,
            enonce: true,
            matiere: { select: { nom: true } },
            cours: { select: { titre: true } },
          },
        },
      },
    });

    if (!circuit) {
      return reply.code(404).send({ error: "Schéma de circuit introuvable" });
    }

    const base = {
      mode: claims.mode,
      exercice: {
        id: circuit.exercice.id,
        titre: titreExercice(circuit.exercice),
        enonce: circuit.exercice.enonce,
        matiere: circuit.exercice.matiere.nom,
      },
      type_circuit: circuit.typeCircuit,
      schema_initial: circuit.schemaInitial,
      composants_autorises: circuit.composantsAutorises,
    };

    if (claims.mode === "prof") {
      return reply.send({
        ...base,
        schema_solution: circuit.schemaSolution,
      });
    }

    return reply.send(base);
  });

  app.post("/atelier/circuit/verifier", async (req, reply) => {
    const claims = extraireClaimsAtelier(req);
    if (!claims) {
      return reply.code(401).send({ error: "Jeton d'atelier manquant, invalide ou expiré" });
    }

    const { schema } = verifierCircuitBody.parse(req.body);

    const circuit = await prisma.schemaCircuit.findUnique({
      where: { exerciceId: claims.exerciceId },
      select: { schemaSolution: true },
    });
    if (!circuit) {
      return reply.code(404).send({ error: "Schéma de circuit introuvable" });
    }

    const solution = schemaCircuitDataSchema.parse(circuit.schemaSolution);
    const resultat = evaluerCircuit(schema, solution);

    if (claims.mode === "etudiant") {
      const etudiant = await assurerEtudiant(claims.etudiantId);
      await prisma.resultat.create({
        data: {
          etudiantId: etudiant.id,
          exerciceId: claims.exerciceId,
          reussi: resultat.valide,
          score: resultat.score,
        },
      });
    }

    return reply.code(200).send({
      valide: resultat.valide,
      score: resultat.score,
      diagnostics: resultat.diagnostics,
    });
  });

  app.put("/atelier/circuit/solution", async (req, reply) => {
    const claims = extraireClaimsAtelier(req);
    if (!claims) {
      return reply.code(401).send({ error: "Jeton d'atelier manquant, invalide ou expiré" });
    }
    if (claims.mode !== "prof") {
      return reply.code(403).send({ error: "Accès réservé au mode professeur" });
    }

    const corps = modifierSolutionBody.parse(req.body);

    const existant = await prisma.schemaCircuit.findUnique({
      where: { exerciceId: claims.exerciceId },
      select: { id: true },
    });
    if (!existant) {
      return reply.code(404).send({ error: "Schéma de circuit introuvable" });
    }

    await prisma.schemaCircuit.update({
      where: { exerciceId: claims.exerciceId },
      data: {
        ...(corps.type_circuit !== undefined ? { typeCircuit: corps.type_circuit } : {}),
        schemaInitial: corps.schema_initial as unknown as Prisma.InputJsonValue,
        schemaSolution: corps.schema_solution as unknown as Prisma.InputJsonValue,
        composantsAutorises: corps.composants_autorises as unknown as Prisma.InputJsonValue,
      },
    });

    if (corps.enonce !== undefined) {
      await prisma.exercice.update({
        where: { id: claims.exerciceId },
        data: { enonce: corps.enonce },
      });
    }

    return reply.code(200).send({ ok: true });
  });
}
