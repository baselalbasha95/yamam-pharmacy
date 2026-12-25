#!/usr/bin/env sh
# Pharmacy sync server (Linux / macOS / Raspberry Pi)
cd "$(dirname "$0")"
[ -x ./pocketbase ] || { echo "Download pocketbase for your system from https://pocketbase.io/docs/ and put it in this folder."; exit 1; }
[ -f sync-key.txt ] || head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n' | cut -c1-16 > sync-key.txt
export SYNC_KEY="$(cat sync-key.txt)"
echo "Sync key: $SYNC_KEY"
echo "Server address: http://$(hostname -I 2>/dev/null | awk '{print $1}'):8090"
mkdir -p pb_public && printf '{"ips":["%s"]}' "$(hostname -I 2>/dev/null | awk '{print $1}')" > pb_public/pc.json # the app shows this address to the other devices
exec ./pocketbase serve --http=0.0.0.0:8090
