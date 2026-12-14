"""
Liaison de la station au compte d'un étudiant (avec un code à 6 chiffres).

Le principe :
  1. la station demande un code au backend          -> elle l'affiche et le dit
  2. l'étudiant donne ce code au tuteur, sur le site -> le MCP lie la station à SON compte
  3. la station demande toutes les 3 s « suis-je liée ? » -> le backend lui donne la clé API de l'étudiant
  4. la station utilise cette clé : les questions vont dans le compte de l'étudiant

Deux modes, choisis à l'allumage (PRÉCÉDENT = sans compte, SUIVANT = avec compte),
et MARCHE tenu 3 s pour passer de l'un à l'autre :
  - « sans compte » : la station utilise sa propre clé (OPENWEBUI_CLE), comme avant
  - « avec compte » : la station affiche un code et travaille avec le compte de l'étudiant

Réglages dans ~/station/station.env (sans eux, seul le mode sans compte existe) :
  STATION_BACKEND_URL=http://100.x.x.x:8001   adresse du backend (Tailscale)
  STATION_ID=station-01                       créé avec  npm run station:creer -- station-01
  STATION_SECRET=...                          affiché UNE fois par cette commande
  STATION_MODE=choix                          au démarrage : choix (défaut), libre ou compte

La clé API de l'étudiant reste en mémoire seulement : elle n'est jamais écrite sur la carte SD.
"""
import os

import requests
from dotenv import load_dotenv

load_dotenv(os.path.expanduser("~/station/station.env"))

URL = os.environ.get("STATION_BACKEND_URL", "").rstrip("/")
ID = os.environ.get("STATION_ID", "")
SECRET = os.environ.get("STATION_SECRET", "")
VERIF_SSL = os.environ.get("OPENWEBUI_VERIF_SSL", "1") != "0"
# Mode au démarrage :
#   "choix"  (défaut) : la station demande -> PRÉCÉDENT = sans compte, SUIVANT = avec compte
#   "libre"           : sans compte directement (clé OPENWEBUI_CLE de la station)
#   "compte"          : avec compte directement (liaison par code)
# MARCHE tenu 3 s passe d'un mode à l'autre pendant que la station tourne.
MODE_DEMARRAGE = os.environ.get("STATION_MODE", "choix").strip().lower()
DELAI = 5  # secondes : le backend doit répondre vite, sinon on réessaie plus tard


class ErreurLiaison(Exception):
    """Backend injoignable, secret refusé, liaison désactivée…"""


def mode_demarrage():
    """Mode au démarrage : "choix", "libre" ou "compte". Sans liaison configurée : toujours "libre"."""
    if not active():
        return "libre"
    return MODE_DEMARRAGE if MODE_DEMARRAGE in ("choix", "libre", "compte") else "choix"


def active():
    """La liaison par code est-elle configurée ? (sinon : mode classique avec OPENWEBUI_CLE)"""
    return bool(URL and ID and SECRET)


def _appel(methode, chemin):
    try:
        reponse = requests.request(methode, URL + chemin, headers={"X-Station-Secret": SECRET},
                                   timeout=DELAI, verify=VERIF_SSL)
    except requests.exceptions.RequestException as erreur:
        raise ErreurLiaison("backend injoignable (" + type(erreur).__name__ + ")") from None
    if reponse.status_code == 401:
        raise ErreurLiaison("station inconnue ou STATION_SECRET incorrect")
    if reponse.status_code == 503:
        raise ErreurLiaison("liaison désactivée sur le serveur (STATION_CLE_CHIFFREMENT)")
    if reponse.status_code >= 400:
        raise ErreurLiaison("le backend a répondu " + str(reponse.status_code))
    return reponse.json() if reponse.content else {}


def etat():
    """{"lie": False, ...} ou {"lie": True, "cle_api": "...", "etudiant": {"nom": "Alice"}}"""
    return _appel("GET", "/stations/" + ID + "/liaison")


def demander_code():
    """Nouveau code de liaison (la station est libérée). Renvoie (code, durée de validité en secondes)."""
    reponse = _appel("POST", "/stations/" + ID + "/code")
    return reponse["code"], int(reponse.get("valable_secondes", 600))


def delier():
    """Libère la station (plus d'étudiant, plus de clé)."""
    _appel("DELETE", "/stations/" + ID + "/liaison")


def code_a_dire(code):
    """« 482913 » -> « 4, 8, 2, 9, 1, 3 » : la voix lit les chiffres un par un."""
    return ", ".join(code)


def code_a_afficher(code):
    """« 482913 » -> « 482 913 » : plus facile à lire."""
    return code[:3] + " " + code[3:]
