"""
Test des 5 BOUTONS de la station (mêmes broches que demo2.py).

Branchement de CHAQUE bouton (bouton poussoir) :
  - une patte  -> le GPIO du bouton (voir le tableau ci-dessous)
  - l'autre patte -> un GND du Raspberry Pi
  Pas besoin de résistance : gpiozero active la résistance de tirage interne (pull-up).
  Bouton à 4 pattes : prends deux pattes en DIAGONALE (sinon le bouton est « toujours appuyé »).

  Bouton      GPIO   broche physique
  MARCHE      27     13
  PARLER      10     19   (GPIO 17 et 12 HS ; SPI désactivé dans config.txt)
  SUIVANT      6     31
  PRECEDENT   13     33
  REPETER     26     37
  GND : broches 6, 9, 14, 20, 25, 30, 34 ou 39

Lancement (depuis le dossier station) :  python3 test_boutons.py
Appuie sur chaque bouton : son nom s'affiche. Ctrl+C pour arrêter.
"""
import time
from signal import pause
from gpiozero import Button

BOUTONS = {            # nom : GPIO   (comme dans demo2.py)
    "MARCHE": 27,
    "PARLER": 10,          # 17 et 12 HS ; 10 libre car SPI désactivé
    "SUIVANT": 6,
    "PRECEDENT": 13,
    "REPETER": 26,
}

boutons = {}
compteur = {nom: 0 for nom in BOUTONS}

for nom, gpio in BOUTONS.items():
    b = Button(gpio, bounce_time=0.05)
    boutons[nom] = b
    if b.is_pressed:
        # au démarrage personne n'appuie : si c'est « appuyé », il y a un court-circuit
        print("ATTENTION :", nom, "(GPIO", str(gpio) + ") est déjà appuyé au démarrage !")
        print("   -> pattes mal choisies (prends la diagonale) ou GPIO touché au GND.")

    def appui(nom=nom, gpio=gpio):
        compteur[nom] += 1
        print(time.strftime("%H:%M:%S"), " ", nom, "appuyé  (GPIO", str(gpio) + ")  x", compteur[nom])

    def relache(nom=nom):
        print("            ", nom, "relâché")

    b.when_pressed = appui
    b.when_released = relache

print("Appuie sur les 5 boutons, un par un. Ctrl+C pour finir.\n")
try:
    pause()
except KeyboardInterrupt:
    print("\nBilan :")
    for nom, gpio in BOUTONS.items():
        etat = "OK" if compteur[nom] > 0 else "RIEN DÉTECTÉ -> vérifier fil GPIO et GND"
        print("  ", nom.ljust(10), "GPIO", str(gpio).rjust(2), ":", etat)
