import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { chiffrer, dechiffrer, genererCode, hacherSecret, secretCorrect, LimiteurEssais } from "../src/lib/stations.js";
import { limiteurLiaison } from "../src/routes/stations.js";
import { prismaMock, resetPrismaMock } from "./mocks/db.js";
import { AUTH, AUTH_SERVICE, authEtudiant, creerApp, type App } from "./helpers.js";

vi.mock("../src/db.js", async () => ({ prisma: (await import("./mocks/db.js")).prismaMock }));

// Même valeur que dans vitest.config.ts
const CLE = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";
const SECRET = "secret-de-la-station-01";
const CLE_API = "sk-cle-api-de-alice-1234567890";

/** Station telle qu'elle est en base. */
const station = (champs: Record<string, unknown> = {}) => ({
  id: "station-01",
  secretHash: hacherSecret(SECRET),
  etudiantId: null,
  cleApi: null,
  nomEtudiant: null,
  code: null,
  codeExpireLe: null,
  lieeLe: null,
  creeLe: new Date("2026-12-14T10:00:00Z"),
  ...champs,
});

const ENTETE_STATION = { "x-station-secret": SECRET };
const dansLeFutur = () => new Date(Date.now() + 5 * 60 * 1000);

describe("outils de liaison (lib/stations)", () => {
  it("chiffre puis déchiffre la clé API, sans jamais la laisser en clair", () => {
    const chiffre = chiffrer(CLE_API, CLE);
    expect(chiffre).not.toContain(CLE_API);
    expect(dechiffrer(chiffre, CLE)).toBe(CLE_API);
    expect(chiffrer(CLE_API, CLE)).not.toBe(chiffre); // iv aléatoire
  });

  it("refuse de déchiffrer avec une autre clé ou une valeur abîmée", () => {
    const chiffre = chiffrer(CLE_API, CLE);
    expect(() => dechiffrer(chiffre, "ff".repeat(32))).toThrow();
    const abime = Buffer.from(chiffre, "base64");
    abime[abime.length - 1]! ^= 1;
    expect(() => dechiffrer(abime.toString("base64"), CLE)).toThrow();
  });

  it("compare le secret de la station à son empreinte", () => {
    expect(secretCorrect(SECRET, hacherSecret(SECRET))).toBe(true);
    expect(secretCorrect("autre", hacherSecret(SECRET))).toBe(false);
  });

  it("génère des codes à 6 chiffres", () => {
    for (let i = 0; i < 50; i++) expect(genererCode()).toMatch(/^\d{6}$/);
  });

  it("bloque après 5 essais ratés, puis débloque après la fenêtre", () => {
    const l = new LimiteurEssais(5, 1000);
    for (let i = 0; i < 5; i++) l.echec("alice", 0);
    expect(l.bloque("alice", 10)).toBe(true);
    expect(l.bloque("bob", 10)).toBe(false);
    expect(l.bloque("alice", 2000)).toBe(false);
  });
});

describe("routes des stations", () => {
  let app: App;
  beforeAll(async () => { app = await creerApp(); });
  afterAll(async () => { await app.close(); });
  beforeEach(() => {
    resetPrismaMock();
    limiteurLiaison.vider();
    prismaMock.station.findUnique.mockResolvedValue(station());
    prismaMock.station.update.mockResolvedValue(station());
    prismaMock.station.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.etudiant.upsert.mockResolvedValue({ id: 1, openwebuiId: "alice" });
    prismaMock.etudiant.findUnique.mockResolvedValue({ id: 1, openwebuiId: "alice" });
  });

  describe("authentification de la station (X-Station-Secret)", () => {
    it("401 sans secret", async () => {
      const r = await app.inject({ method: "POST", url: "/stations/station-01/code" });
      expect(r.statusCode).toBe(401);
    });

    it("401 avec un mauvais secret", async () => {
      const r = await app.inject({ method: "POST", url: "/stations/station-01/code", headers: { "x-station-secret": "faux" } });
      expect(r.statusCode).toBe(401);
      expect(prismaMock.station.update).not.toHaveBeenCalled();
    });

    it("401 pour une station inconnue (même message)", async () => {
      prismaMock.station.findUnique.mockResolvedValue(null);
      const r = await app.inject({ method: "GET", url: "/stations/inconnue/liaison", headers: ENTETE_STATION });
      expect(r.statusCode).toBe(401);
      expect(r.json().error).toBe("Station inconnue ou secret incorrect");
    });

    it("401 si l'identifiant contient des caractères interdits", async () => {
      const r = await app.inject({ method: "GET", url: "/stations/st%2F01/liaison", headers: ENTETE_STATION });
      expect(r.statusCode).toBe(401);
      expect(prismaMock.station.findUnique).not.toHaveBeenCalled();
    });

    it("le jeton du MCP ne suffit pas : il faut le secret de la station", async () => {
      const r = await app.inject({ method: "GET", url: "/stations/station-01/liaison", headers: AUTH });
      expect(r.statusCode).toBe(401);
    });
  });

  describe("POST /stations/{station}/code", () => {
    it("crée un code à 6 chiffres valable 10 minutes et libère la station", async () => {
      const r = await app.inject({ method: "POST", url: "/stations/station-01/code", headers: ENTETE_STATION });
      expect(r.statusCode).toBe(201);
      const corps = r.json();
      expect(corps.code).toMatch(/^\d{6}$/);
      expect(corps.valable_secondes).toBe(600);
      const donnees = prismaMock.station.update.mock.calls[0]![0].data;
      expect(donnees.code).toBe(corps.code);
      expect(donnees.etudiantId).toBeNull();
      expect(donnees.cleApi).toBeNull();
      expect(donnees.codeExpireLe.getTime()).toBeGreaterThan(Date.now() + 590 * 1000);
    });

    it("retire d'abord les codes expirés des autres stations", async () => {
      await app.inject({ method: "POST", url: "/stations/station-01/code", headers: ENTETE_STATION });
      const appel = prismaMock.station.updateMany.mock.calls[0]![0];
      expect(appel.where.codeExpireLe.lt).toBeInstanceOf(Date);
      expect(appel.data).toEqual({ code: null, codeExpireLe: null });
    });

    it("tire un autre code si le premier est déjà pris (P2002)", async () => {
      prismaMock.station.update
        .mockRejectedValueOnce(Object.assign(new Error("unique"), { code: "P2002" }))
        .mockResolvedValueOnce(station());
      const r = await app.inject({ method: "POST", url: "/stations/station-01/code", headers: ENTETE_STATION });
      expect(r.statusCode).toBe(201);
      expect(prismaMock.station.update).toHaveBeenCalledTimes(2);
    });
  });

  describe("GET /stations/{station}/liaison", () => {
    it("station libre : lie=false", async () => {
      prismaMock.station.findUnique.mockResolvedValue(station({ code: "123456", codeExpireLe: dansLeFutur() }));
      const r = await app.inject({ method: "GET", url: "/stations/station-01/liaison", headers: ENTETE_STATION });
      expect(r.statusCode).toBe(200);
      expect(r.json()).toEqual({ lie: false, code_en_attente: true });
    });

    it("station liée : renvoie la clé API déchiffrée et le prénom", async () => {
      prismaMock.station.findUnique.mockResolvedValue(
        station({ etudiantId: 1, cleApi: chiffrer(CLE_API, CLE), nomEtudiant: "Alice", lieeLe: new Date("2026-12-14T15:00:00Z") }),
      );
      const r = await app.inject({ method: "GET", url: "/stations/station-01/liaison", headers: ENTETE_STATION });
      expect(r.statusCode).toBe(200);
      expect(r.json()).toEqual({
        lie: true,
        cle_api: CLE_API,
        etudiant: { nom: "Alice" },
        liee_le: "2026-12-14T15:00:00.000Z",
      });
    });

    it("clé illisible (clé de chiffrement changée) : la station est libérée", async () => {
      prismaMock.station.findUnique.mockResolvedValue(station({ etudiantId: 1, cleApi: chiffrer(CLE_API, "ff".repeat(32)) }));
      const r = await app.inject({ method: "GET", url: "/stations/station-01/liaison", headers: ENTETE_STATION });
      expect(r.json()).toEqual({ lie: false, code_en_attente: false });
      expect(prismaMock.station.update.mock.calls[0]![0].data.etudiantId).toBeNull();
    });
  });

  describe("DELETE /stations/{station}/liaison", () => {
    it("libère la station", async () => {
      const r = await app.inject({ method: "DELETE", url: "/stations/station-01/liaison", headers: ENTETE_STATION });
      expect(r.statusCode).toBe(204);
      const donnees = prismaMock.station.update.mock.calls[0]![0].data;
      expect(donnees).toMatchObject({ etudiantId: null, cleApi: null, nomEtudiant: null });
    });
  });

  describe("POST /etudiants/{id}/stations/lier (appelé par le MCP)", () => {
    const lier = (corps: unknown, headers: Record<string, string> = AUTH, id = "alice") =>
      app.inject({ method: "POST", url: `/etudiants/${id}/stations/lier`, headers, payload: corps as object });

    it("lie la station du code à l'étudiant, avec la clé API CHIFFRÉE", async () => {
      prismaMock.station.findFirst.mockResolvedValue(station({ code: "482913", codeExpireLe: dansLeFutur() }));
      const r = await lier({ code: "482913", cle_api: CLE_API, nom: "Alice" });
      expect(r.statusCode).toBe(200);
      expect(r.json()).toEqual({ station: "station-01", liee: true });

      const recherche = prismaMock.station.findFirst.mock.calls[0]![0];
      expect(recherche.where.code).toBe("482913");
      expect(recherche.where.codeExpireLe.gt).toBeInstanceOf(Date); // un code expiré ne marche pas

      const donnees = prismaMock.station.update.mock.calls[0]![0].data;
      expect(donnees.etudiantId).toBe(1);
      expect(donnees.cleApi).not.toContain(CLE_API);
      expect(dechiffrer(donnees.cleApi, CLE)).toBe(CLE_API);
      expect(donnees.nomEtudiant).toBe("Alice");
      expect(donnees.code).toBeNull(); // un code ne sert qu'une fois
    });

    it("400 si le code n'existe pas ou a expiré", async () => {
      prismaMock.station.findFirst.mockResolvedValue(null);
      const r = await lier({ code: "000000", cle_api: CLE_API });
      expect(r.statusCode).toBe(400);
      expect(prismaMock.station.update).not.toHaveBeenCalled();
    });

    it("400 si le code n'a pas 6 chiffres ou si la clé manque", async () => {
      expect((await lier({ code: "12ab56", cle_api: CLE_API })).statusCode).toBe(400);
      expect((await lier({ code: "123456" })).statusCode).toBe(400);
    });

    it("429 après 5 codes faux (impossible de deviner un code)", async () => {
      prismaMock.station.findFirst.mockResolvedValue(null);
      for (let i = 0; i < 5; i++) expect((await lier({ code: "000000", cle_api: CLE_API })).statusCode).toBe(400);
      expect((await lier({ code: "000000", cle_api: CLE_API })).statusCode).toBe(429);
      // un autre étudiant n'est pas bloqué
      expect((await lier({ code: "000000", cle_api: CLE_API }, authEtudiant("bob"), "bob")).statusCode).toBe(400);
    });

    it("403 si l'{id} n'est pas l'étudiant identifié", async () => {
      const r = await lier({ code: "123456", cle_api: CLE_API }, AUTH, "bob");
      expect(r.statusCode).toBe(403);
    });

    it("403 pour le jeton service", async () => {
      const r = await lier({ code: "123456", cle_api: CLE_API }, AUTH_SERVICE);
      expect(r.statusCode).toBe(403);
    });

    it("401 sans JWT d'identité", async () => {
      const r = await lier({ code: "123456", cle_api: CLE_API }, { authorization: AUTH.authorization });
      expect(r.statusCode).toBe(401);
    });
  });

  describe("DELETE /etudiants/{id}/stations", () => {
    it("libère les stations de l'étudiant (et seulement les siennes)", async () => {
      prismaMock.station.updateMany.mockResolvedValue({ count: 1 });
      const r = await app.inject({ method: "DELETE", url: "/etudiants/alice/stations", headers: AUTH });
      expect(r.statusCode).toBe(200);
      expect(r.json()).toEqual({ deliees: 1 });
      const appel = prismaMock.station.updateMany.mock.calls[0]![0];
      expect(appel.where).toEqual({ etudiantId: 1 });
      expect(appel.data.cleApi).toBeNull();
    });

    it("étudiant inconnu : rien à délier", async () => {
      prismaMock.etudiant.findUnique.mockResolvedValue(null);
      const r = await app.inject({ method: "DELETE", url: "/etudiants/alice/stations", headers: AUTH });
      expect(r.json()).toEqual({ deliees: 0 });
      expect(prismaMock.station.updateMany).not.toHaveBeenCalled();
    });
  });
});
