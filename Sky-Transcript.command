#!/bin/bash
# Sky-Transcript pour Mac : double-clique sur ce fichier.
# La toute première fois, dans le Terminal : chmod +x Sky-Transcript.command
cd "$(dirname "$0")" || exit 1
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js est introuvable. Installe-le depuis https://nodejs.org puis relance ce fichier."
  read -r -p "Appuie sur Entrée pour fermer."
  exit 1
fi
node server.js
