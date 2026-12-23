# Project Context & Claude Code Auto-Sync

This workspace automatically syncs every Claude Code chat turn into `.claude-sync/` (via `.claude/settings.json` hooks) and injects unseen Claude Code turns into Antigravity before each turn (via `.agents/hooks.json`).

- **Rolling Claude Code summary**: `.claude-sync/latest.md`
- **Full per-session Claude transcripts**: `.claude-sync/sessions/`
- **Sync metadata**: `.claude-sync/state.json`

If you need earlier context beyond the turns auto-injected into the current conversation, read `.claude-sync/latest.md` or the session archive in `.claude-sync/sessions/`.
