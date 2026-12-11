"""
Test de l'ÉCRAN LCD + du MICRO avec le bouton PARLER (mêmes branchements que demo2.py).

  Bouton PARLER : une patte -> GPIO 10 (broche 19), l'autre -> GND (broche 20)
  Écran LCD I2C : GND -> GND · VCC -> 5 V (broche 2 ou 4) · SDA -> broche 3 · SCL -> broche 5
  Micro INMP441 (I2S) : SCK -> GPIO 18 (broche 12) · WS -> GPIO 19 (broche 35)
                        SD -> GPIO 20 (broche 38) · VDD -> 3,3 V · GND -> GND · L/R -> GND
  Haut-parleur : USB

Ce que fait le test :
  1. l'écran affiche « Appuie sur PARLER »
  2. 1er appui  -> le micro enregistre (l'écran compte les secondes)
  3. 2e appui   -> fin : l'écran affiche la durée et le NIVEAU du son enregistré
  4. l'enregistrement est rejoué dans le haut-parleur : tu dois entendre ta voix
  Ctrl+C pour arrêter.

Lancement (depuis le dossier station) :  python3 test_lcd_micro.py
"""
import os as _os, sys as _sys
_sys.path.insert(0, _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "..", "modules"))  # les modules (écran, micro, voix…) sont dans station/modules (dossier voisin)
import array
import subprocess
import time
import wave

import smbus
from gpiozero import Button

import lcd
from micro import MICRO, ouvrir_micro, fermer_micro, amplifier

GPIO_PARLER = 10                 # broche 19 (comme demo2.py)
FICHIER = "/tmp/test_micro.wav"

# --- 1. L'écran : on cherche son adresse (0x27 ou 0x3F) -----------------------------
bus = smbus.SMBus(1)
adresse_lcd = None
for adresse in (0x27, 0x3F):
    try:
        bus.read_byte(adresse)
        adresse_lcd = adresse
        break
    except OSError:
        pass
if adresse_lcd is None:
    print("ÉCRAN : introuvable (ni 0x27 ni 0x3F) -> le test continue dans le terminal.")
    print("   -> vérifie SDA (broche 3), SCL (broche 5), GND, VCC au 5 V ; puis  i2cdetect -y 1")
else:
    print("ÉCRAN : trouvé à l'adresse", hex(adresse_lcd))
    lcd.ADRESSE = adresse_lcd
lcd.initialiser()
lcd.afficher("TEST ECRAN + MICRO", "Si tu lis ceci,", "l'ecran marche !", "")
print("   -> si l'écran est allumé mais VIDE : tourne le petit potentiomètre bleu derrière (contraste)")
time.sleep(3)

# --- 2. Le micro : est-ce que la carte son I2S existe ? -------------------------------
cartes = subprocess.run(["arecord", "-l"], capture_output=True, text=True).stdout
if "sndrpigooglevoi" in cartes:
    print("MICRO : carte son I2S trouvée (googlevoicehat).")
else:
    print("MICRO : carte son I2S INTROUVABLE -> vérifie la ligne  dtoverlay=googlevoicehat-soundcard  dans config.txt")
    print("   cartes vues :\n" + cartes)


def niveau(fichier):
    """Durée (s) et niveau max (%) d'un fichier WAV 16 bits."""
    with wave.open(fichier) as w:
        duree = w.getnframes() / w.getframerate()
        echantillons = array.array("h", w.readframes(w.getnframes()))
    pic = max((abs(e) for e in echantillons), default=0)
    return duree, 100 * pic / 32767


def rejouer(fichier):
    for commande in (["pw-play", fichier], ["aplay", "-q", fichier]):
        try:
            subprocess.run(commande, check=True)
            return True
        except (FileNotFoundError, subprocess.CalledProcessError):
            pass
    return False


# --- 3. La boucle : PARLER -> enregistre -> PARLER -> analyse + rejoue ----------------
parler = Button(GPIO_PARLER, bounce_time=0.05)
print("\nAppuie sur PARLER pour enregistrer, re-appuie pour arrêter. Ctrl+C pour finir.\n")
try:
    while True:
        lcd.afficher("TEST MICRO", "Appuie sur PARLER", "pour enregistrer", "")
        parler.wait_for_press(); parler.wait_for_release()
        print("PARLER : micro ouvert, parle !")
        processus = ouvrir_micro(FICHIER)
        debut = time.time()
        while not parler.is_pressed:
            lcd.ecrire("J'ecoute... " + str(int(time.time() - debut)) + " s", 1)
            lcd.ecrire("PARLER = stop", 2)
            time.sleep(0.2)
        parler.wait_for_release()
        fermer_micro(processus)
        try:
            duree, pic = niveau(FICHIER)
        except (wave.Error, FileNotFoundError, EOFError):
            print("MICRO : aucun fichier enregistré -> arecord a échoué (carte son ?)")
            lcd.afficher("TEST MICRO", "Rien enregistre !", "Voir le terminal", "")
            time.sleep(3)
            continue
        print(f"PARLER : stop. Durée {duree:.1f} s, niveau max {pic:.0f} %")
        if pic < 1:
            verdict = "SILENCE -> micro muet"
            print("   -> le fichier est vide : vérifie SD (broche 38), SCK (12), WS (35), VDD, GND, L/R")
        elif pic < 5:
            verdict = "Tres faible"
            print("   -> très faible mais présent : parle plus près (demo2 amplifie avec sox)")
        else:
            verdict = "Micro OK !"
        lcd.afficher("Duree : " + f"{duree:.1f}" + " s", "Niveau : " + f"{pic:.0f}" + " %", verdict, "Lecture...")
        print("   -> lecture dans le haut-parleur...")
        if not rejouer(amplifier(FICHIER)):
            print("   -> impossible de rejouer (ni pw-play ni aplay)")
        time.sleep(1)
except KeyboardInterrupt:
    lcd.afficher("Test fini", "", "", "")
    print("\nFini.")
