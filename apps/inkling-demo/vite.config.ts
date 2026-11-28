import { frontEndConfig } from '@kobato/pack/vite/front-end-config'
import { defineConfig } from 'vite'
import svgr from 'vite-plugin-svgr'

export default defineConfig(
  frontEndConfig({
    appDir: 'apps/inkling-demo',
    port: 4323,
    identityDir: 'apps/inkling-demo',
    plugins: {
      trailing: [svgr()],
    },
    server: {
      allowedHosts: true,
    },
    preview: {
      allowedHosts: true,
    },
  }),
)
