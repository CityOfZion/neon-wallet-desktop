import crypto from 'crypto'
import fs from 'fs/promises'
import path from 'path'

import { getChangelogNote, getCurrentVersion } from './utils'

// Runs in the CircleCI `draft_release` job, after the mac, Windows and Linux builds are attached to the workspace
const DIST_PATH = path.resolve(__dirname, '../dist')
const OUTPUT_PATH = path.resolve(__dirname, '../release-notes.md')

async function main() {
  const version = await getCurrentVersion()

  const changelogNote = await getChangelogNote(version)
  if (!changelogNote) {
    throw new Error(`There is no changelog entry for version ${version} in the English changelog.json`)
  }

  const builds = [
    { name: 'MacOS Universal', fileName: `NeonWallet-${version}-mac.dmg` },
    { name: 'Linux deb', fileName: `NeonWallet-${version}-linux.deb` },
    { name: 'Linux AppImage', fileName: `NeonWallet-${version}-linux.AppImage` },
    { name: 'Windows 64-bit', fileName: `NeonWallet-${version}-win.exe`, isWindows: true },
  ]

  const lines = ['## **Build checksums:**', '']

  for (const { name, fileName, isWindows } of builds) {
    const fileBuffer = await fs.readFile(path.join(DIST_PATH, fileName))
    const checksum = crypto.createHash('sha256').update(fileBuffer).digest('hex')
    const command = isWindows ? `certutil -hashfile ${fileName} SHA256` : `sha256sum ${fileName}`

    lines.push(`### **${name}**:`, `&emsp;Checksum: \`${checksum}\``, `&emsp;Command: \`${command}\``, '')
  }

  lines.push("## What's New", '', ...changelogNote.changes.map(change => `- **${change}**`), '')

  const notes = lines.join('\n')

  await fs.writeFile(OUTPUT_PATH, notes, 'utf-8')

  console.log(notes)
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
