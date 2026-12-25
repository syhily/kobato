export const securitySettings = {
  'admin.settings.security.csrf.title': 'CSRF protection',
  'admin.settings.security.csrf.description':
    'Cross-site request forgery protection. Every /rpc/* endpoint requires a valid X-CSRF-Token header. When off, no request verifies the token — only for debugging or special deployments.',
  'admin.settings.security.csrf.enable': 'Enable CSRF protection',
  'admin.settings.security.csrf.enableHint': 'When off, every API call skips token verification.',
  'admin.settings.security.exempt.title': 'Path exemptions',
  'admin.settings.security.exempt.description':
    'Requests matching these prefixes skip CSRF verification. Use for webhook callbacks or endpoints that need token-free access; /rpc and /api prefixes cannot be exempted.',
  'admin.settings.security.exempt.paths': 'Exempt paths',
  'admin.settings.security.exempt.pathsHint': 'Enter a path prefix (e.g. /webhook/github); up to {max} entries.',
  'admin.settings.security.exempt.empty': 'No exempt paths. Every request must carry a token.',
  'admin.settings.security.exempt.add': 'Add path',
  'admin.settings.security.exempt.limit': 'Limit: {max} entries',
  'admin.settings.security.removeItem': 'Remove this item',
  'admin.settings.security.cors.title': 'CORS policy',
  'admin.settings.security.cors.description':
    'Cross-origin resource sharing. When enabled, the listed external origins may access site resources from the browser. An empty list mirrors the request origin (for development).',
  'admin.settings.security.cors.enable': 'Enable CORS',
  'admin.settings.security.cors.enableHint': 'When off, the browser rejects every cross-origin request.',
  'admin.settings.security.cors.origins': 'Allowed origins',
  'admin.settings.security.cors.originsHint':
    'Each origin must be a complete URL (e.g. https://example.com); up to {max} entries. Leave empty for mirror mode.',
  'admin.settings.security.cors.warning':
    'Security notice: this CORS configuration allows credentials (cookies). Adding an untrusted third-party origin can enable session hijacking or CSRF attacks — only add domains you trust.',
  'admin.settings.security.cors.mirror': 'Mirror mode: every request origin is allowed automatically.',
  'admin.settings.security.cors.add': 'Add origin',
  'admin.settings.security.cors.limit': 'Limit: {max} entries',
  'admin.settings.security.passkey.title': 'Passkey sign-in',
  'admin.settings.security.passkey.description':
    'When on, users can sign in without a password using a Passkey (fingerprint, face recognition, hardware key).',
  'admin.settings.security.passkey.enable': 'Enable Passkey sign-in',
  'admin.settings.security.passkey.enableHint': 'When on, users can register a Passkey from their profile.',
  'admin.settings.security.passkey.requireDomain':
    'Enabling Passkeys requires the site to use a publicly reachable HTTPS domain.',
  'admin.settings.security.passkey.domainWarning':
    'The current domain does not meet the Passkey requirement (a public HTTPS domain is required; localhost and IP addresses are not allowed).',
  'admin.settings.mail.toggle.title': 'Mail master switch',
  'admin.settings.mail.toggle.description':
    'When off, comment / reply / approval / notification emails are no longer sent (no error — only a debug log).',
  'admin.settings.mail.toggle.enable': 'Enable mail sending',
  'admin.settings.mail.toggle.enableHint': 'In production, run "Test send" first, then turn this on.',
  'admin.settings.mail.toggle.enableLabel': 'Send notification emails',
  'admin.settings.mail.toggle.notifications': 'Notification emails',
  'admin.settings.mail.toggle.notificationsHint':
    'Direct messages and system alerts also send mail. On by default once mail is enabled; when off they stay in-app only.',
  'admin.settings.mail.toggle.notificationsLabel': 'Email direct messages and system alerts',
  'admin.settings.mail.test.title': 'Test send',
  'admin.settings.mail.test.description':
    'Independent of the master switch — verify the connection right after configuring.',
  'admin.settings.mail.test.to': 'Recipient',
  'admin.settings.mail.test.toHint': "Defaults to the site author's email; any reachable address works.",
  'admin.settings.mail.test.sent': 'Test email sent — check the inbox.',
  'admin.settings.mail.test.failed': 'Test send failed',
  'admin.settings.mail.test.sending': 'Sending…',
  'admin.settings.mail.test.submit': 'Send test',
  'admin.settings.mail.test.missingMailgun': 'Fill in and save the Mailgun domain, API key and sender first',
  'admin.settings.mail.test.missingSmtp': 'Fill in and save the SMTP host, user, password and sender first',
  'admin.settings.mail.test.invalidEmail': 'Enter a valid email address',
  'admin.settings.mail.mailgun.title': 'Mailgun configuration',
  'admin.settings.mail.mailgun.description':
    'Configure the Mailgun sending domain and API key. Changes apply immediately. US region only.',
  'admin.settings.mail.mailgun.domain': 'Sending domain',
  'admin.settings.mail.mailgun.domainHint': 'A domain verified in the Mailgun console, e.g. mg.example.com.',
  'admin.settings.mail.mailgun.keepKey': 'Keep the current key',
  'admin.settings.mail.mailgun.keyHintEmpty':
    'Not configured yet. Generate a private key under Settings → API Keys in the Mailgun console (key-... or MG_...).',
  'admin.settings.mail.mailgun.keyPlaceholder': 'Paste the Mailgun Private API Key',
  'admin.settings.mail.smtp.title': 'SMTP configuration',
  'admin.settings.mail.smtp.description': 'Configure the SMTP host, port and credentials. Changes apply immediately.',
  'admin.settings.mail.smtp.host': 'Server host',
  'admin.settings.mail.smtp.hostHint': 'e.g. smtp.example.com.',
  'admin.settings.mail.smtp.port': 'Port',
  'admin.settings.mail.smtp.portHint': 'Common ports: 25, 587, 465.',
  'admin.settings.mail.smtp.user': 'User name',
  'admin.settings.mail.smtp.userHint': 'SMTP login account, usually an email address.',
  'admin.settings.mail.smtp.pass': 'Password',
  'admin.settings.mail.smtp.keepPass': 'Keep the current password',
  'admin.settings.mail.smtp.passHintEmpty': 'Not configured yet.',
  'admin.settings.mail.smtp.passPlaceholder': 'Enter the SMTP password',
  'admin.settings.mail.smtp.secure': 'Use TLS',
  'admin.settings.mail.smtp.secureHint': 'Port 465 usually needs this; port 587 depends on the server.',
  'admin.settings.mail.smtp.secureLabel': 'Enable TLS (SSL)',
  'admin.settings.mail.smtp.requireTls': 'Require TLS',
  'admin.settings.mail.smtp.requireTlsHint': 'Force STARTTLS and reject plaintext delivery. Keep this on.',
  'admin.settings.mail.smtp.requireTlsLabel': 'Force TLS (requireTLS)',
  'admin.settings.mail.smtp.verify': 'Verify certificate',
  'admin.settings.mail.smtp.verifyHint':
    "Verify the SMTP server's TLS certificate. Turning this off allows man-in-the-middle attacks — only for debugging self-signed certificates.",
  'admin.settings.mail.smtp.verifyLabel': 'Verify the TLS certificate',
  'admin.settings.mail.sender.title': 'Sender address',
  'admin.settings.mail.sender.description':
    'The From address recipients see. Shared by every provider and stored separately, so switching providers never loses it.',
  'admin.settings.mail.sender.label': 'Sender address',
  'admin.settings.mail.sender.hint': 'Must be on a sending domain verified by the current provider.',
  'admin.settings.mail.provider.title': 'Mail provider',
  'admin.settings.mail.provider.description':
    'Pick the service used to send mail. The fields below change with the provider.',
  'admin.settings.mail.provider.label': 'Provider',
  'admin.settings.mail.provider.hint': 'SMTP suits your own mail server; Mailgun suits hosted mail.',
  'admin.settings.mail.provider.placeholder': 'Select a provider',
  'admin.settings.mail.mailgun.apiKey': 'API Key',
  'admin.settings.mail.mailgun.domainPlaceholder': 'mg.example.com',
  'admin.settings.mail.test.placeholder': 'someone@example.com',
  'admin.settings.mail.smtp.hostPlaceholder': 'smtp.example.com',
  'admin.settings.mail.smtp.userPlaceholder': 'postmaster@example.com',
  'admin.settings.mail.sender.placeholder': 'noreply@example.com',
  'admin.settings.rateLimit.description':
    'Rate limits per scenario. IP and email counters share one configuration; requests over the cap within the window are rejected.',
  'admin.settings.rateLimit.quick.1m': '1 min',
  'admin.settings.rateLimit.quick.5m': '5 min',
  'admin.settings.rateLimit.quick.15m': '15 min',
  'admin.settings.rateLimit.quick.30m': '30 min',
  'admin.settings.rateLimit.quick.1h': '1 hour',
  'admin.settings.rateLimit.quick.6h': '6 hours',
  'admin.settings.rateLimit.quick.12h': '12 hours',
  'admin.settings.rateLimit.quick.24h': '24 hours',
  'admin.settings.rateLimit.seconds': '{seconds} s',
  'admin.settings.rateLimit.table.scenario': 'Scenario',
  'admin.settings.rateLimit.table.window': 'Time window',
  'admin.settings.rateLimit.table.maxAttempts': 'Max attempts',
  'admin.settings.rateLimit.resetAll': 'Reset all to defaults',
  'admin.settings.rateLimit.advanced': 'Advanced options ({count} items)',
  'admin.settings.rateLimit.resetAria': 'Reset {title} to defaults',
  'admin.settings.rateLimit.resetTitle': 'Reset to defaults',
  'admin.settings.rateLimit.group.auth': 'Authentication & sign-in',
  'admin.settings.rateLimit.group.passwordReset': 'Password reset',
  'admin.settings.rateLimit.group.admin': 'Admin actions',
  'admin.settings.rateLimit.bucket.signIn.title': 'Sign-in rate limit',
  'admin.settings.rateLimit.bucket.signIn.description':
    'Sign-in retry cap, counted separately per client IP and target email with this shared configuration. Every attempt counts, successful or not; too many failures temporarily lock the account.',
  'admin.settings.rateLimit.bucket.comment.title': 'Comment rate limit',
  'admin.settings.rateLimit.bucket.comment.description':
    'Anonymous comment submissions, counted separately per visitor IP and author email with this shared configuration. Signed-in admins are exempt.',
  'admin.settings.rateLimit.bucket.like.title': 'Like rate limit',
  'admin.settings.rateLimit.bucket.like.description':
    'Post/page likes counted per IP; only new likes count — removing a like costs nothing.',
  'admin.settings.rateLimit.bucket.resource.title': 'Public resource rate limit',
  'admin.settings.rateLimit.bucket.resource.description':
    'Access to public resources (RSS, sitemap, OG images, avatars) counted per client IP.',
  'admin.settings.rateLimit.bucket.otpSend.title': 'OTP send rate limit',
  'admin.settings.rateLimit.bucket.otpSend.description':
    'OTP code emails sent during sign-in, counted separately per client IP and target email with this shared configuration.',
  'admin.settings.rateLimit.bucket.otpVerify.title': 'OTP verify rate limit',
  'admin.settings.rateLimit.bucket.otpVerify.description':
    'OTP code verification, counted separately per client IP and target email with this shared configuration.',
  'admin.settings.rateLimit.bucket.passkeyAuth.title': 'Passkey sign-in rate limit',
  'admin.settings.rateLimit.bucket.passkeyAuth.description':
    'Passkey challenge and completion requests counted per client IP.',
  'admin.settings.rateLimit.bucket.passkeyManage.title': 'Passkey management rate limit',
  'admin.settings.rateLimit.bucket.passkeyManage.description':
    'Passkey registration, credential deletion and sign-in-method changes (password / email link / Passkey) counted per client IP.',
  'admin.settings.rateLimit.bucket.passwordReset.title': 'Password reset rate limit',
  'admin.settings.rateLimit.bucket.passwordReset.description':
    'The public lostpassword form, counted separately per client IP and target email with this shared configuration.',
  'admin.settings.rateLimit.bucket.passwordResetTarget.title': 'Password reset rate limit (per target)',
  'admin.settings.rateLimit.bucket.passwordResetTarget.description':
    'Admin-triggered "send password reset" actions counted per target user id.',
  'admin.settings.rateLimit.bucket.invite.title': 'Invite rate limit',
  'admin.settings.rateLimit.bucket.invite.description':
    'Admin invitations for new authors, counted separately per client IP and per admin + target email with this shared configuration.',
  'admin.settings.observability.connection.title': 'OpenObserve connection',
  'admin.settings.observability.connection.description':
    'Enter the OpenObserve origin and credentials, save, then test the connection. A successful test initializes the monitoring assets.',
  'admin.settings.observability.connection.endpoint': 'Endpoint',
  'admin.settings.observability.connection.endpointHint':
    'Origin only, for example https://obs.example.com; plain HTTP is accepted only for loopback or private-network addresses. Only this server contacts the endpoint — visitors’ browsers never see it',
  'admin.settings.observability.connection.endpointPlaceholder': 'https://obs.example.com',
  'admin.settings.observability.connection.organization': 'Site name (organization)',
  'admin.settings.observability.connection.organizationHint':
    'The name of this site in OpenObserve, also used as the organization; created on demand after a successful test',
  'admin.settings.observability.connection.username': 'Username',
  'admin.settings.observability.connection.password': 'Password',
  'admin.settings.observability.connection.keepPassword': 'Keep the current password',
  'admin.settings.observability.connection.passwordHintEmpty': 'No password stored yet',
  'admin.settings.observability.connection.passwordPlaceholder': 'Enter the OpenObserve password',
  'admin.settings.observability.connection.test': 'Test connection',
  'admin.settings.observability.connection.testing': 'Testing…',
  'admin.settings.observability.connection.testFailed': 'Connection test failed',
  'admin.settings.observability.connection.testHint':
    'The test uses saved settings only: clicking commits this card first, then runs the test. The test also syncs the monitoring assets, so it can take a few seconds.',
  'admin.settings.observability.connection.unsaved':
    'The connection settings could not be saved; fix them before testing.',
  'admin.settings.observability.connection.verified': 'Connection verified',
  'admin.settings.observability.connection.unverified': 'Connection not verified yet',
  'admin.settings.observability.connection.testSucceeded': 'Connection test passed',
  'admin.settings.observability.connection.version': 'OpenObserve version: {version}',
  'admin.settings.observability.connection.provisionRetryHint':
    'Use “Resync” on the monitoring dashboards card to retry the asset sync.',
  'admin.settings.observability.reporting.title': 'Data reporting',
  'admin.settings.observability.reporting.description':
    'Controls server-side traces, metrics, logs and browser RUM reporting.',
  'admin.settings.observability.reporting.gate': 'Test the connection successfully before changing these switches.',
  'admin.settings.observability.reporting.runtime': 'Runtime status',
  'admin.settings.observability.reporting.enabled': 'Enable reporting',
  'admin.settings.observability.reporting.enabledHint': 'Master switch for server-side traces and metrics',
  'admin.settings.observability.reporting.logs': 'Log shipping',
  'admin.settings.observability.reporting.logsHint': 'Ship server logs to OpenObserve',
  'admin.settings.observability.reporting.frontend': 'Browser RUM',
  'admin.settings.observability.reporting.frontendHint':
    'Collect page performance, resources and errors; only active for a verified connection on a build that injects the bootstrap',
  'admin.settings.observability.reporting.sessionSampleRate': 'RUM session sample rate (0-100)',
  'admin.settings.observability.reporting.sessionSampleRateHint':
    'Percentage; 100 collects everything, 0 disables collection',
  'admin.settings.observability.reporting.clientIdentity': 'Visitor identity',
  'admin.settings.observability.reporting.clientIdentityHint':
    'Anonymous forwards nothing. Forward attaches the visitor address and browser agent so OpenObserve can enrich country-level geo and browser/OS/device families; visitors must accept a privacy consent banner first, and OpenObserve needs ZO_HTTP_REAL_IP_SOURCE=RightmostXForwardedFor. Raw addresses are never stored.',
  'admin.settings.observability.reporting.clientIdentity.anonymous': 'Anonymous',
  'admin.settings.observability.reporting.clientIdentity.forward': 'Forward (consent-gated)',
  'admin.settings.observability.reporting.sampleRate': 'Server sample rate (0-1)',
  'admin.settings.observability.reporting.sampleRateHint': '0 samples nothing, 1 samples everything',
  'admin.settings.observability.reporting.includeRedactedSql': 'Record redacted SQL',
  'admin.settings.observability.reporting.includeRedactedSqlHint': 'Attach redacted SQL statements to traces',
  'admin.settings.observability.reporting.retentionDays': 'Retention days (0-3650)',
  'admin.settings.observability.reporting.retentionDaysHint':
    "0 keeps OpenObserve's own retention policy; a positive value makes Kobato enforce it on every save and at startup",
  'admin.settings.observability.reporting.lastError': 'Last error',
  'admin.settings.observability.reporting.lastErrorHint':
    'Contains only an error code and a field name; copy it when reporting a problem',
  'admin.settings.observability.reporting.phase.loading': 'Reading…',
  'admin.settings.observability.reporting.phase.disabled': 'Disabled',
  'admin.settings.observability.reporting.phase.unverified': 'Awaiting verification',
  'admin.settings.observability.reporting.phase.invalid': 'Invalid configuration',
  'admin.settings.observability.reporting.phase.running': 'Running',
  'admin.settings.observability.reporting.phase.failed': 'Failed',
  'admin.settings.observability.reporting.exportError':
    'Latest OTLP export failed ({signal}, {error}) at {time} — telemetry is dropped until OpenObserve recovers.',
  'admin.settings.observability.assets.title': 'Monitoring dashboards',
  'admin.settings.observability.assets.description':
    'A verified connection initializes the default assets: 4 dashboards, the privacy pipeline and the browser RUM token.',
  'admin.settings.observability.assets.state': 'Asset status',
  'admin.settings.observability.assets.statusLoading': 'Reading the status…',
  'admin.settings.observability.assets.provisioned': 'Provisioned',
  'admin.settings.observability.assets.notProvisioned': 'Not provisioned yet',
  'admin.settings.observability.assets.current': 'The assets match this build',
  'admin.settings.observability.assets.outdated':
    'The assets are outdated; they upgrade automatically on the next start, or use “Resync” now',
  'admin.settings.observability.assets.includes':
    'Default dashboards: requests, errors, performance and browser RUM — plus the privacy pipeline and the browser RUM token.',
  'admin.settings.observability.assets.dashboardsSynced': 'Dashboards ready: {dashboards}',
  'admin.settings.observability.assets.organizationCreated': 'Organization created',
  'admin.settings.observability.assets.organizationExists': 'Organization already exists',
  'admin.settings.observability.assets.rumTokenCreated': 'RUM token generated and stored encrypted',
  'admin.settings.observability.assets.rumTokenExists': 'Reusing the existing RUM token',
  'admin.settings.observability.assets.pipelineInstalled': 'Privacy pipeline installed',
  'admin.settings.observability.assets.token': 'Browser RUM token',
  'admin.settings.observability.assets.tokenHint':
    'Read-only; written automatically by a connection test or an asset sync',
  'admin.settings.observability.assets.tokenConfigured': 'Configured (ends with …{mask})',
  'admin.settings.observability.assets.tokenMissing': 'Not configured yet; written after a successful connection test',
  'admin.settings.observability.assets.resync': 'Resync',
  'admin.settings.observability.assets.resyncing': 'Syncing…',
  'admin.settings.observability.assets.provisionFailed': 'Asset sync failed',
  'admin.settings.observability.assets.resyncHint':
    'Recreate or update the dashboards and pipeline from the saved settings; the connection must be verified first.',
  'admin.settings.observability.tooltip.endpoint':
    'The OpenObserve origin this server exports traces, metrics, logs and relayed browser RUM to. Prerequisite: a reachable OpenObserve deployment — HTTPS for public hosts, plain HTTP only for loopback or private-network addresses. Visitors’ browsers never contact it.',
  'admin.settings.observability.tooltip.organization':
    'The OpenObserve organization owning this site’s streams and dashboards; it doubles as the RUM application id. Nothing to prepare — a successful connection test creates it when missing.',
  'admin.settings.observability.tooltip.username':
    'OpenObserve user for the management APIs and OTLP ingestion. Prerequisite: permission to list and create organizations, manage functions, pipelines, dashboards and RUM tokens, and ingest telemetry.',
  'admin.settings.observability.tooltip.password':
    'Stored encrypted like every settings secret; leave blank to keep the stored one. Changing endpoint, organization, username or password invalidates the verification — re-run the connection test.',
  'admin.settings.observability.tooltip.enabled':
    'Master switch for server-side traces and metrics. Prerequisite: a verified connection — run one successful connection test first.',
  'admin.settings.observability.tooltip.logs':
    'Ships privacy-projected server logs to the kobato_logs stream. Prerequisite: “Enable reporting” is on. The projection keeps only closed fields — never URLs, queries or payloads.',
  'admin.settings.observability.tooltip.frontend':
    'Collects page performance, resources and errors through the slim SDK, posted to the same-origin relay — OpenObserve needs no public exposure or CORS entry. Prerequisite: a verified connection with the privacy pipeline installed (done by the connection test).',
  'admin.settings.observability.tooltip.sessionSampleRate':
    'Percentage of browser sessions that report RUM; 0 collects nothing.',
  'admin.settings.observability.tooltip.clientIdentity':
    'Anonymous forwards no visitor identity. Forward attaches the visitor address and browser agent so OpenObserve can enrich country-level geography and browser/OS/device families. Prerequisites: ZO_HTTP_REAL_IP_SOURCE=RightmostXForwardedFor on OpenObserve, and the visitor’s consent to the privacy banner. Raw addresses are never stored.',
  'admin.settings.observability.tooltip.sampleRate':
    'Share of server traces kept, between 0 and 1; 1 keeps everything.',
  'admin.settings.observability.tooltip.includeRedactedSql':
    'Attaches redacted SQL statements (all parameter values removed) to database spans. No OpenObserve prerequisite.',
  'admin.settings.observability.tooltip.retentionDays':
    'Days OpenObserve keeps each Kobato-owned stream. 0 leaves the OpenObserve instance policy untouched; a positive value is enforced on every save and at startup. OpenObserve OSS rounds retention to whole days.',
  'admin.settings.observability.tooltip.token':
    'Written automatically by the connection test and injected by the same-origin relay into every browser batch; it never reaches a document. Rotate it in OpenObserve, then re-run the connection test to refresh.',
  'admin.settings.rateLimit.error.windowInteger': 'The time window must be a whole number of seconds',
  'admin.settings.rateLimit.error.windowMin': 'The time window must be at least {min} seconds',
  'admin.settings.rateLimit.error.windowMax': 'The time window must not exceed {max} seconds (24 hours)',
  'admin.settings.rateLimit.error.attemptsInteger': 'The maximum attempts must be a whole number',
  'admin.settings.rateLimit.error.attemptsMin': 'The maximum attempts must be at least {min}',
  'admin.settings.rateLimit.error.attemptsMax': 'The maximum attempts must not exceed {max}',
  'admin.settings.security.error.dangerousExemptPath':
    'Exempt paths cannot blanket-disable CSRF for RPC or API endpoints. Paths starting with /rpc/ or /api/ are not allowed.',
  'admin.settings.security.error.passkeyDomainRequired':
    'Configure the site domain first (Site address in the website settings) before enabling Passkey.',
  'admin.settings.security.error.passkeyHttpsRequired':
    'Passkey requires the site to use a publicly reachable HTTPS domain (localhost and IP addresses are not supported).',
  'admin.settings.mail.error.hostnameInvalid':
    'Enter a hostname or domain (letters / digits / `-` / `.` only); no scheme, port, path or IP address',
  'admin.settings.observability.error.endpointInvalid':
    'Enter the OpenObserve origin only (for example https://obs.example.com) — no path, query string or credentials',
  'admin.settings.observability.error.endpointHttps':
    'A remote OpenObserve endpoint must use HTTPS; plain HTTP is only allowed for loopback addresses',
  'admin.settings.observability.error.organizationInvalid':
    'The site name must be 1–64 letters, digits, `_` or `-`, starting with a letter or digit',
  'admin.settings.observability.error.incomplete': 'Missing observability setting: {field}',
  'admin.settings.observability.error.config':
    'The observability settings are invalid; check the endpoint, organization, username and password',
  'admin.settings.observability.error.unreachable':
    'Could not reach OpenObserve; check the endpoint and the network connection',
  'admin.settings.observability.error.unauthorized': 'OpenObserve rejected the username or password',
  'admin.settings.observability.error.forbidden': 'The OpenObserve account is not allowed to perform this operation',
  'admin.settings.observability.error.organizationUnavailable':
    'The OpenObserve organization “{organization}” is unavailable; the account must be a root user with organization creation through ingestion enabled',
  'admin.settings.observability.error.health': 'OpenObserve is not healthy; check the server status',
  'admin.settings.observability.error.upstream': 'OpenObserve returned an unexpected response',
  'admin.settings.observability.error.provisionFailed':
    'The connection is verified, but the OpenObserve assets could not be synced; retry the asset sync',
  'admin.settings.observability.error.notVerified': 'Test the connection successfully before provisioning OpenObserve',
  'admin.settings.observability.error.assetsUnavailable':
    'The bundled OpenObserve assets are unavailable; reinstall or rebuild the application',
} as const
