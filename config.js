/* J·MOS // Central Runtime Configuration
 * AUTH_MODE:
 *   - "open"    : Zero-PAT instant loading from bundled privacy-filtered ./vault-index.json (default)
 *   - "private" : Zero-data public shell; requires Fine-grained PAT (or future Supabase/Cloudflare Auth)
 * Tip: Even in "open" mode, appending `?auth=1` to the URL reveals the AUTH modal if needed.
 */
window.JMOS_CONFIG = {
  BRAND_NAME: "J·MOS",
  BRAND_SUBTITLE: "INVESTMENT · MACRO · KNOWLEDGE TERMINAL",
  AUTH_MODE: "open",
  WEB_REPO: "exon6/j-mos",
  VAULT_REPO: "exon6/obsidian-vault",
  GDRIVE_FOLDER: "Obsidian/J-MOS",
};
