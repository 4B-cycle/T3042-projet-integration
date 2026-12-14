#!/bin/bash
# =====================================================================================
#  Prépare la station pour le mode AVEC COMPTE, puis la lance.
#  Sur le Raspberry Pi, depuis le dossier station :   bash modules/configurer_liaison.sh
#
#  1. passe le dépôt sur la branche « station » et la met à jour
#  2. demande les 3 réglages (adresse du backend, STATION_ID, STATION_SECRET) et les écrit dans ~/station/station.env
#  3. vérifie que le backend répond
#  4. recompile le micro (micro_pio) si besoin, puis lance demo2.py
# =====================================================================================
set -e
cd "$(dirname "$0")/.."          # le dossier station
DEPOT="$(cd .. && pwd)"
ENV="$HOME/station/station.env"

echo "=== 1. Branche « station » ==="
git -C "$DEPOT" fetch
git -C "$DEPOT" checkout station
git -C "$DEPOT" pull

echo "=== 2. Réglages de la liaison (Entrée = garder la valeur actuelle) ==="
mkdir -p "$(dirname "$ENV")"; touch "$ENV"
actuel() { grep -E "^$1=" "$ENV" | tail -1 | cut -d= -f2-; }
regler() {   # regler NOM valeur : remplace la ligne ou l'ajoute
    if grep -qE "^$1=" "$ENV"; then sed -i "s|^$1=.*|$1=$2|" "$ENV"; else echo "$1=$2" >> "$ENV"; fi
}
for NOM in STATION_BACKEND_URL STATION_ID STATION_SECRET; do
    VAL="$(actuel $NOM)"
    case $NOM in
        STATION_BACKEND_URL) AIDE="ex. http://100.x.y.z:8001 (adresse Tailscale du PC du backend)";;
        STATION_ID) AIDE="ex. station-01";;
        STATION_SECRET) AIDE="donné par lancer-tout.ps1 / station:creer";;
    esac
    read -r -p "$NOM [$AIDE] (actuel : ${VAL:-vide}) : " NOUVEAU
    [ -n "$NOUVEAU" ] && regler "$NOM" "$NOUVEAU"
done
grep -qE "^STATION_MODE=" "$ENV" || echo "STATION_MODE=choix" >> "$ENV"

echo "=== 3. Le backend répond ? ==="
URL="$(actuel STATION_BACKEND_URL)"
if curl -fsS --max-time 5 "$URL/health" >/dev/null; then
    echo "OK : $URL/health"
else
    echo "ATTENTION : $URL/health ne répond pas (backend éteint, mauvaise adresse ou Tailscale ?)."
    echo "La station réessaiera toute seule toutes les 30 s."
fi

echo "=== 4. Micro + lancement ==="
[ -x modules/micro_pio ] || bash modules/installer_micro_pio.sh
echo "Au démarrage : PRÉCÉDENT = sans compte · SUIVANT = avec compte (code à donner au tuteur)."
python3 demo2.py
