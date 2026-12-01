import { startKobato } from '@kobato/server/bootstrap/start-kobato'

import { clientAssetsRoot } from '@/server/client-assets-root'
import { getViteDevServer } from '@/server/dev-server-ref'
import {
  createKobatoWorkspaceApp,
  WORKSPACE_COOKIE_EXEMPT_PREFIXES,
  WORKSPACE_INSTALL_GATE_POLICY,
} from '@/server/workspace/workspace-app'

const app = await startKobato({
  listener: import.meta.env.PROD ? { mode: 'bind' } : { mode: 'host', server: getViteDevServer()?.httpServer ?? null },
  mount: (mounted) => {
    mounted.route('/', createKobatoWorkspaceApp(clientAssetsRoot()))
  },
  installGate: WORKSPACE_INSTALL_GATE_POLICY,
  cookieExemptPrefixes: WORKSPACE_COOKIE_EXEMPT_PREFIXES,
})

export default app
