# Source this file: puts the node/pnpm installed by setup-node.sh on PATH
TOOLS="${CLAUDE_DECK_TOOLS:-$HOME/.cache/claude-deck-build}"
if [ -x "$TOOLS/node/bin/node" ]; then
  export PATH="$TOOLS/node/bin:$PATH"
fi
