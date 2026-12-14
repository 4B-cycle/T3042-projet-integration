"""
Test du POTENTIOMÈTRE (mêmes branchements que demo2.py), lu par l'ADS1115 sur A0.

Branchement de l'ADS1115 (convertisseur analogique -> numérique, bus I2C) :
  - VDD  -> 3,3 V (broche 1)
  - GND  -> GND (broche 6)
  - SCL  -> GPIO 3 / SCL (broche 5)
  - SDA  -> GPIO 2 / SDA (broche 3)
  - ADDR -> GND  (adresse 0x4B, vue par i2cdetect -y 1)
  (l'écran LCD est sur le même bus I2C, adresse 0x27 : c'est normal)

Branchement du potentiomètre (3 pattes) :
  - patte de GAUCHE  -> GND
  - patte du MILIEU  -> A0 de l'ADS1115   (le curseur)
  - patte de DROITE  -> 3,3 V
  (si le sens est inversé, échange les pattes de gauche et de droite)

Lancement (depuis le dossier station) :  python3 test_potar.py
Tourne le bouton : la valeur doit aller de ~0 V à ~3,3 V. Ctrl+C pour arrêter.
"""
import time
import smbus

ADS_ADRESSE = 0x4B        # ADS1115 : répond en 0x4B (testé avec i2cdetect -y 1) — avant 0x48
CANAL_POTAR = 1           # potentiomètre sur A1 (branché ainsi dans la boîte)


def ads_lire(bus, canal):
    """Tension sur A0..A3, en volts (même calcul que demo2.py)."""
    config = 0x8000 | ((0x4 + canal) << 12) | 0x0200 | 0x0100 | 0x0080 | 0x0003
    bus.write_i2c_block_data(ADS_ADRESSE, 0x01, [config >> 8, config & 0xFF])
    time.sleep(0.01)
    haut, bas = bus.read_i2c_block_data(ADS_ADRESSE, 0x00, 2)
    valeur = (haut << 8) | bas
    if valeur > 0x7FFF:
        valeur = 0
    return valeur * 4.096 / 32768


bus = smbus.SMBus(1)
try:
    bus.read_byte(ADS_ADRESSE)
    print("ADS1115 trouvé à l'adresse 0x4B. Tourne le potentiomètre.\n")
except OSError:
    print("ADS1115 INTROUVABLE à 0x4B.")
    print("  -> vérifie VDD, GND, SDA (broche 3), SCL (broche 5), ADDR au GND")
    print("  -> tape  i2cdetect -y 1  : tu dois voir 4b (et 27 pour l'écran)")
    raise SystemExit

try:
    while True:
        v = ads_lire(bus, CANAL_POTAR)
        volume = 10 + min(v / 3.3, 1) * 90          # le volume que demo2.py mettrait
        barre = "#" * int(min(v / 3.3, 1) * 30)
        print(f"A0 = {v:4.2f} V  |{barre:<30}|  volume ≈ {int(round(volume / 5) * 5)} %", end="\r")
        time.sleep(0.2)
except KeyboardInterrupt:
    print("\nFini. Toujours 0 V -> curseur (milieu) pas sur A0 ou 3,3 V absent. "
          "Toujours 3,3 V -> GND absent.")
