#!/bin/bash
# Compile micro_pio (le micro INMP441 sur le PIO du Pi 5). Se lance d'où on veut :  bash station/modules/installer_micro_pio.sh
set -e
cd "$(dirname "$0")"
sudo apt install -y git build-essential
[ -d "$HOME/rpi-utils" ] || git clone --depth 1 https://github.com/raspberrypi/utils.git "$HOME/rpi-utils"
P="$HOME/rpi-utils/piolib"
gcc -O2 -o micro_pio micro_pio.c "$P/piolib.c" "$P/pio_rp1.c" "$P/library_piochips.c" -I "$P/include" -lpthread
echo "OK : ./micro_pio compilé"
