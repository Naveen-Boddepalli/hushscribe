import { build } from 'vite'
import manifest from './package.json' with { type: 'json' }

// Bundle the app's TypeScript helpers, leaving Node dependencies (including native ONNX) external.
await build({
  configFile: false,
  build: {
    target: 'node24',
    minify: false,
    lib: { entry: 'server.mjs', formats: ['es'], fileName: () => 'server.mjs' },
    rollupOptions: { external: (id) => id.startsWith('node:') || Object.keys(manifest.dependencies).some(pkg => id === pkg || id.startsWith(pkg + '/')) },
  },
})
