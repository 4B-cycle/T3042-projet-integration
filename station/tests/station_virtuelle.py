"""
STATION VIRTUELLE : teste la liaison station <-> compte SANS le Raspberry Pi.

Fait exactement ce que fait la station en mode « avec compte », mais dans le terminal :
  1. demande un code au backend et l'affiche
  2. attend que l'étudiant écrive au tuteur « lie ma station <code> »
  3. affiche « Bonjour <prénom> » et permet de poser des questions AU CLAVIER,
     envoyées au tuteur avec la clé du compte de l'étudiant

Marche sur n'importe quel PC (Windows, Mac, Linux) ou sur le Pi par SSH.
  pip install requests python-dotenv
  python station/tests/station_virtuelle.py                 (réglages demandés au clavier)
  python station/tests/station_virtuelle.py --env chemin/vers/station.env

Réglages utilisés (dans le fichier --env ou demandés) :
  STATION_BACKEND_URL, STATION_ID, STATION_SECRET   (donnés par lancer-tout.ps1)
  OPENWEBUI_URL, MODELE                              (comme dans station.env du Pi)
"""
import argparse
import os
import sys
import time

from dotenv import load_dotenv

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ICI, "..", "modules"))

parser = argparse.ArgumentParser(description="Station virtuelle (test de la liaison sans le Pi)")
parser.add_argument("--env", default=os.path.expanduser("~/station/station.env"),
                    help="fichier de réglages (par défaut ~/station/station.env)")
args = parser.parse_args()
if os.path.exists(args.env):
    load_dotenv(args.env)
    print("Réglages lus dans", args.env)

AIDES = {
    "STATION_BACKEND_URL": "adresse du backend, ex. http://100.x.y.z:8001",
    "STATION_ID": "ex. station-01",
    "STATION_SECRET": "le secret donné par lancer-tout.ps1",
    "OPENWEBUI_URL": "adresse d'Open WebUI, ex. http://100.x.y.z:3000",
    "MODELE": "identifiant du modèle tuteur dans Open WebUI",
}
for nom, aide in AIDES.items():
    if not os.environ.get(nom):
        os.environ[nom] = input(f"{nom} ({aide}) : ").strip()

import liaison   # noqa: E402  (après les réglages : ces modules les lisent à l'import)
import tuteur    # noqa: E402


def ligne(texte=""):
    print(texte, flush=True)


def attendre_liaison():
    """Comme la station : code -> attente -> clé de l'étudiant. Renvoie le prénom (ou None)."""
    reponse = liaison.etat()
    if reponse.get("lie"):
        tuteur.utiliser_cle(reponse["cle_api"])
        return (reponse.get("etudiant") or {}).get("nom"), True
    code, duree = liaison.demander_code()
    fin = time.time() + duree - 10
    ligne("\n" + "=" * 46)
    ligne(f"   CODE DE LA STATION :   {liaison.code_a_afficher(code)}")
    ligne("=" * 46)
    ligne(f"Sur le site, connecté avec le compte étudiant, écris au tuteur :")
    ligne(f"      lie ma station {code}")
    ligne("(j'attends… Ctrl+C pour arrêter)")
    while True:
        time.sleep(3)
        reponse = liaison.etat()
        if reponse.get("lie"):
            tuteur.utiliser_cle(reponse["cle_api"])
            return (reponse.get("etudiant") or {}).get("nom"), False
        if time.time() > fin:
            code, duree = liaison.demander_code()
            fin = time.time() + duree - 10
            ligne(f"Code expiré : nouveau code {liaison.code_a_afficher(code)}  ->  lie ma station {code}")
        else:
            print(".", end="", flush=True)


def main():
    if not liaison.active():
        sys.exit("Il manque STATION_BACKEND_URL, STATION_ID ou STATION_SECRET.")
    ligne(f"\nBackend : {liaison.URL}   ·   Station : {liaison.ID}")
    try:
        nom, deja = attendre_liaison()
    except liaison.ErreurLiaison as erreur:
        sys.exit(f"\nPROBLÈME avec le backend : {erreur}")
    ligne("")
    ligne(("Déjà liée. " if deja else "") + f"Bonjour {nom or ''} ! La station est liée à ton compte. ✅")
    ligne("\nPose tes questions au clavier (comme si tu parlais à la station).")
    ligne("Idées : « Où j'en suis dans mes révisions ? » · « Quelles sont mes lacunes ? » · « Qu'est-ce que j'ai dans mon agenda ? »")
    ligne("Commandes : delier (libère la station) · quitter\n")
    while True:
        try:
            question = input("Toi > ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if not question:
            continue
        if question.lower() in ("quitter", "exit", "q"):
            break
        if question.lower() == "delier":
            liaison.delier()
            ligne("Station déliée. Relance le programme pour un nouveau code.")
            break
        depart = time.time()
        reponse, code = tuteur.talk_to_tuteur(question)
        if code == 401:
            ligne("Tuteur > [401] la clé n'est plus valable (station déliée ?). Relance le programme.")
            break
        if code != 200:
            ligne(f"Tuteur > [erreur {code}] {reponse[:300]}")
            continue
        ligne(f"Tuteur ({time.time() - depart:.0f} s) > {reponse}\n")
    ligne("Fin.")


if __name__ == "__main__":
    main()
