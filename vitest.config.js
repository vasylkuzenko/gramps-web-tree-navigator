import {resolve} from 'node:path'
import {defineConfig} from 'vitest/config'
import {translations} from './rollup.config.mjs'

export default defineConfig(({mode}) => {
  const plugins = [translations()]
  const environment = 'happy-dom'
  if (mode !== 'host') {
    return {plugins, test: {environment, setupFiles: ['./test/setup.js']}}
  }

  if (!process.env.GRAMPS_WEB_DIR) {
    throw new Error('Set GRAMPS_WEB_DIR to a Gramps Web checkout with dependencies installed')
  }
  const root = resolve(process.env.GRAMPS_WEB_DIR)
  return {
    plugins,
    server: {fs: {allow: [root, process.cwd()]}},
    resolve: {alias: {'gramps-host': resolve(root, 'src')}},
    test: {
      environment,
      setupFiles: [resolve(root, 'test/setup.js')],
      include: ['test/host/*.host.js'],
      server: {deps: {inline: ['@material/material-color-utilities']}},
    },
  }
})
