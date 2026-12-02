import { defineConfig } from '@rspack/cli'
import { createConfig } from './rspack.config.ts'
const c = createConfig({ apiOrigin: 'http://127.0.0.1:8126' })
export default defineConfig({ ...c, output: { ...c.output, path: '/root/work/gme/dist' } })
