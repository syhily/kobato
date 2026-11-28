import { type RouteConfig, index, route } from '@react-router/dev/routes'

export default [
  index('routes/_index.tsx'),
  route('basic', 'routes/basic.tsx'),
  route('minimal', 'routes/minimal.tsx'),
  route('multiplayer', 'routes/multiplayer.tsx'),
  route('designsandbox', 'routes/designsandbox.tsx'),
  route('contentrestricted', 'routes/contentrestricted.tsx'),
  route('html-output', 'routes/html-output.tsx'),
  route('music-player', 'routes/music-player.tsx'),
] satisfies RouteConfig
