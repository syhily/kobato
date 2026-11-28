import { appDefines, readAppPackage } from '@kobato/pack/vite/app-metadata'
import { defineConfig } from 'vite'

export default defineConfig({
  define: appDefines(readAppPackage('apps/inkling-demo')),
  optimizeDeps: {
    noDiscovery: true,
  },
  resolve: {
    tsconfigPaths: true,
  },
})
