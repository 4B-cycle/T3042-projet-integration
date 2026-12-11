"""
Test de la LDR (capteur de lumière), mêmes branchements que demo2.py, lue par l'ADS1115 sur A1.

Branchement de l'ADS1115 : identique à test_potar.py
  - VDD -> 3,3 V (broche 1), GND -> GND (broche 6)
  - SCL -> GPIO 3 (broche 5), SDA -> GPIO 2 (broche 3), ADDR -> GND (adresse 0x4B, vue par i2cdetect -y 1)

Branchement de la LDR = un PONT DIVISEUR (LDR + résistance fixe) :
  - patte 1 de la LDR      -> 3,3 V
  - patte 2 de la LDR      -> A1 de l'ADS1115  ET  une résistance fixe (ex. 10 kohms)
  - autre patte de la résistance -> GND
  => plus il y a de lumière, plus la tension sur A1 MONTE (c'est ce que demo2.py attend)
  Une LDR n'a pas de sens : les 2 pattes sont pareilles.

Lancement (depuis le dossier station) :  python3 test_ldr.py
Cache la LDR avec ta main, puis éclaire-la avec ton téléphone. Ctrl+C pour arrêter.
"""
import time
import smbus

ADS_ADRESSE = 0x4B        # ADS1115 : répond en 0x4B (testé avec i2cdetect -y 1) — avant 0x48
CANAL_LDR = 0             # LDR sur A0 (branchée ainsi dans la boîte)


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
    print("ADS1115 trouvé à l'adresse 0x4B. Cache puis éclaire la LDR.\n")
except OSError:
    print("ADS1115 INTROUVABLE à 0x4B.")
    print("  -> vérifie VDD, GND, SDA (broche 3), SCL (broche 5), ADDR au GND")
    print("  -> tape  i2cdetect -y 1  : tu dois voir 4b (et 27 pour l'écran)")
    raise SystemExit

vmin, vmax = 9, 0
try:
    while True:
        v = ads_lire(bus, CANAL_LDR)
        vmin, vmax = min(vmin, v), max(vmax, v)
        lumiere = round(0.25 + 0.75 * min(v / 3.3, 1), 1)   # force des LED dans demo2.py
        barre = "#" * int(min(v / 3.3, 1) * 30)
        print(f"A1 = {v:4.2f} V  |{barre:<30}|  LED à {int(lumiere * 100)} %   "
              f"(min {vmin:.2f} / max {vmax:.2f})", end="\r")
        time.sleep(0.2)
except KeyboardInterrupt:
    print(f"\nFini. Écart mesuré : {vmax - vmin:.2f} V.")
    if vmax - vmin < 0.2:
        print("La valeur ne bouge presque pas -> LDR ou résistance fixe mal branchée.")
    elif vmax < 0.1:
        print("Toujours ~0 V -> pas de 3,3 V sur la LDR, ou A1 pas branché.")
    else:
        print("La LDR réagit : OK. (Si c'est inversé, échange LDR et résistance.)")
