/**
 * Single source of truth for the plugin identity: package.json.
 * The Host entry, the Client bundle id and the bundle patch all derive from it.
 */
import fs from 'node:fs'

const manifest = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

export const PKG_NAME = manifest.name
export const VERSION = manifest.version
export const PKG = manifest
