import path from "node:path";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import Fastify from "fastify";
import { ZodError } from "zod";
import { config } from "./config.js";
import { openapiDocument } from "./docs/openapi.js";
import { verifierToken } from "./plugins/auth.js";
import { agendaRoutes } from "./routes/agenda.js";
import { rappelsRoutes } from "./routes/rappels.js";
import { tutoratRoutes } from "./routes/tutorat.js";
import { examensRoutes } from "./routes/examens.js";
import { resultatsRoutes } from "./routes/resultats.js";
import { dashboardPageRoute, dashboardRoutes } from "./routes/dashboard.js";
import { circuitsPublicRoutes, circuitsRoutes } from "./routes/circuits.js";

/** Construit l'application (séparée de server.ts pour pouvoir la tester sans ouvrir de port). */
export async function buildApp() {
  const app = Fastify({ logger: { level: config.LOG_LEVEL } });

  // Gestion centralisée des erreurs : on renvoie de vrais codes HTTP, car le MCP
  // traduit 404 en "Élément introuvable" et tout code >= 400 en "demande refusée".
  app.setErrorHandler((erreur, req, reply) => {
    if (erreur instanceof ZodError) {
      return reply
        .code(400)
        .send({ error: "Données invalides", details: erreur.issues });
    }
    const statut = (erreur as { statusCode?: number }).statusCode;
    if (statut && statut < 500) {
      return reply.code(statut).send({ error: (erreur as Error).message });
    }
    req.log.error(erreur); // le détail reste dans les logs, pas dans la réponse
    return reply.code(500).send({ error: "Erreur interne" });
  });

  // Documentation Swagger : /docs (interface) et /docs/json (document brut).
  // Enregistrée HORS du bloc protégé ci-dessous, donc accessible sans jeton :
  // c'est pourquoi on peut la désactiver avec ENABLE_DOCS=false en production.
  // Mode "static" : on fournit notre document écrit à la main (src/docs/openapi.ts).
  if (config.ENABLE_DOCS) {
    await app.register(swagger, {
      mode: "static",
      specification: { document: openapiDocument },
    });
    await app.register(swaggerUi, { routePrefix: "/docs" });
  }

  // Route publique, sans jeton : pour vérifier que le serveur tourne (Docker, supervision).
  app.get("/health", async () => ({ status: "ok" }));

  // Page du dashboard, publique MAIS accessible seulement avec un lien signé et temporaire
  // (fabriqué par POST /etudiants/{id}/dashboard/lien) : voir routes/dashboard.ts.
  await app.register(dashboardPageRoute);
  await app.register(circuitsPublicRoutes);

  // Interface statique de l'atelier électronique (HTML/CSS/JS natifs) sur /ui/
  const dossierUi = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/ui");
  await app.register(fastifyStatic, {
    root: dossierUi,
    prefix: "/ui/",
    decorateReply: false,
  });

  // Tout ce qui est enregistré dans ce bloc passe d'abord par verifierToken : il identifie l'appelant
  // (étudiant ou service) et refuse (403) l'accès aux données d'un autre étudiant.
  await app.register(async (protege) => {
    protege.addHook("onRequest", verifierToken);
    await protege.register(rappelsRoutes);
    await protege.register(agendaRoutes);
    await protege.register(tutoratRoutes);
    await protege.register(examensRoutes);
    await protege.register(resultatsRoutes);
    await protege.register(dashboardRoutes);
    await protege.register(circuitsRoutes);
  });

  return app;
}
