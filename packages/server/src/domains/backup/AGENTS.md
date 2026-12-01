# Backup domain conventions

- A backup is a gzipped tar of exactly three payloads: `kobato.db`, `analytics.duckdb`, env-converged
  `kobato.config.json`; the disposable `<storage.data>/cache` tree is NOT included.
- Optional password encryption (`backup.encryption`): enabling REQUIRES a stored password — the section schema rejects
  `enabled` without one and the create path fails closed; `resolveStoredEncryptionPassword()` is the single reader.
  Encrypted archives carry the `.enc` suffix, and that suffix — not a stream probe — is how the list, the encryption
  check, and the download know. The archive streams through chunked AES-256-GCM; reordering, truncation, and forged
  lengths fail authentication (`BackupDecryptionError.kind` splits `'auth'` from `'format'`).
- Restore applies the three payloads IN ORDER: content DB → analytics sidecar (skipped on setup) → config. A successful
  completion wipes the cache tree before `restartServer()`; `success=false` rollbacks never wipe. The staged config is
  validated during staging AND again before the first swap against the checks the next boot applies — a config the next
  boot would reject aborts with 400 and no swap; a config write failure is warn-only and never rolls back completed
  engine swaps.
- Swap crash consistency: boot runs `recoverPreRestoreFiles()` BEFORE the engines open (a mid-swap crash means renaming
  the `.pre-restore` sibling back); before every restore `discardSwapLeftovers()` deletes leftovers STRICTLY — a failed
  delete aborts.
- Wrong passwords surface as `BackupPasswordError` (400), descriptor `backup.error.passwordWrong` — the client matches
  THAT key, never localized prose; a stored-backup password requirement answers `{passwordRequired: true}`.
- A backup row's `storage_path` rides inside the restored database: every stream and delete path re-checks it against
  the backup key grammar — the download refuses with 400, deletes drop the row and never touch the named object.
- Encrypted uploads: `admin.backup.uploadRestore` (oRPC multipart) stages the raw bytes and answers
  `{encrypted, token}`; the UI then calls `admin.backup.uploadRestoreDecrypt`, whose rate limiter rides the implementer
  so the budget burns BEFORE input parsing. The perimeter injects the `afterReopen` hook that records the
  `backup_restored` audit — the domain never imports audit. The restore endpoints declare a 30-minute
  `requestTimeoutMs`; downloads use the CSRF-exempt GET and stream through `getBackupStream`, never the capped buffer
  read.
