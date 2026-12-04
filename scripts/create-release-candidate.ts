import { format } from 'date-fns'
import inquirer from 'inquirer'
import isEqual from 'lodash/isEqual'

import type { TChangelogNote } from './utils'
import {
  DEVELOPMENT_BRANCH_NAME,
  getCurrentVersion,
  getProductionVersion,
  getReleaseCandidateBranchName,
  LOCALES_PATH,
  PRODUCTION_BRANCH_NAME,
  readChangelog,
  runCommand,
  runCommandWithOutput,
  verifyIfBranchIsDev,
  verifyIfGitIsClean,
  writeChangelog,
} from './utils'

const TEMP_BRANCH_NAME = 'release-temp'

async function bumpVersion() {
  const { value: selectedBumpType } = await inquirer.prompt([
    {
      type: 'select',
      message: 'Select the bump type',
      name: 'value',
      loop: false,
      default: 'patch',
      choices: [
        { value: 'patch', name: 'Patch' },
        { value: 'minor', name: 'Minor' },
        { value: 'major', name: 'Major' },
      ],
    },
  ])

  const stdout = await runCommand(`npm version ${selectedBumpType} --no-git-tag-version --no-commit-hooks`)
  const bumpedVersion = stdout.trim().replace(/^v/, '')

  // Committed straight to dev so dev always holds the version being released
  await runCommand('git add package.json package-lock.json')
  await runCommand(`git commit -m "Bump version to ${bumpedVersion}" --no-verify`)
  await runCommand(`git push origin ${DEVELOPMENT_BRANCH_NAME} --no-verify`)

  return bumpedVersion
}

// The English changelog entry is shown in the app and used as the "What's New" section of the GitHub release
async function createOrUpdateChangelog(version: string) {
  const changelog = await readChangelog()

  const currentNoteIndex = changelog.notes.findIndex(note => note.version === version)
  const currentNote = changelog.notes[currentNoteIndex]

  const { value } = await inquirer.prompt([
    {
      type: 'editor',
      message: 'Enter the release notes',
      name: 'value',
      default: JSON.stringify(
        currentNote || {
          changes: [],
          date: format(new Date(), 'yyyy-MM-dd'),
          url: `https://github.com/CityOfZion/neon-wallet-desktop/releases/tag/v${version}`,
          version,
        },
        null,
        2
      ),
      postfix: '.json',
    },
  ])

  const updatedNote: TChangelogNote = JSON.parse(value)

  if (!Array.isArray(updatedNote.changes) || updatedNote.changes.length === 0) {
    throw new Error('The release notes must have at least one change.')
  }

  if (isEqual(currentNote, updatedNote)) return

  if (currentNoteIndex >= 0) {
    changelog.notes[currentNoteIndex] = updatedNote
  } else {
    changelog.notes.push(updatedNote)
  }

  await writeChangelog(changelog)

  try {
    console.log('Translating changelog to other locales…')
    await runCommandWithOutput('npm run translate')
    await runCommandWithOutput(`npx eslint "${LOCALES_PATH}/**/*.json" --fix`)
  } catch {
    const { value: didTranslate } = await inquirer.prompt([
      {
        type: 'confirm',
        message:
          'It was not possible to translate the changelog automatically. Please translate it manually and confirm once done. Did you translate it already?',
        name: 'value',
      },
    ])

    if (!didTranslate) {
      throw new Error('Changelog translation is required to proceed.')
    }
  }

  // Committed straight to dev so dev always holds the changelog being released
  await runCommand(`git add ${LOCALES_PATH}`)
  await runCommand(`git commit -m "Update changelog for v${version}" --no-verify`)
  await runCommand(`git push origin ${DEVELOPMENT_BRANCH_NAME} --no-verify`)
}

async function exit(code: number, branchName?: string, removeReleaseCandidateBranch?: boolean) {
  await runCommand('git merge --abort').catch(() => {})
  await runCommand(`git checkout ${DEVELOPMENT_BRANCH_NAME}`).catch(() => {})
  await runCommand(`git branch -D ${TEMP_BRANCH_NAME}`).catch(() => {})

  if (branchName && removeReleaseCandidateBranch) {
    await runCommand(`git branch -D ${branchName}`).catch(() => {})
  }

  process.exit(code)
}

async function main() {
  let branchName: string | undefined

  try {
    await verifyIfGitIsClean()
    await verifyIfBranchIsDev()

    await runCommand('git pull')

    console.log('Installing dependencies…')
    await runCommandWithOutput('npm install')

    await runCommand(`git fetch origin ${PRODUCTION_BRANCH_NAME}:${PRODUCTION_BRANCH_NAME}`)

    const { value: shouldGenerateBuild } = await inquirer.prompt([
      {
        type: 'confirm',
        message: 'Do you want to generate the build? (skip it when only updating the release candidate, e.g. notes)',
        name: 'value',
        default: true,
      },
    ])

    const productionVersion = await getProductionVersion()
    const currentVersion = await getCurrentVersion()

    // dev still holds the production version, so this is the first release candidate of a new version
    const version = productionVersion === currentVersion ? await bumpVersion() : currentVersion

    await createOrUpdateChangelog(version)

    branchName = getReleaseCandidateBranchName(version)

    await runCommand(`git branch ${branchName}`).catch(() => {})

    // A temp branch lets a later run of this script refresh an existing release candidate branch from dev. `-B` resets a
    // temp branch left over by a previous failed run instead of failing
    await runCommand(`git checkout -B ${TEMP_BRANCH_NAME}`)

    // Merging (instead of rebasing) keeps the commit hashes, so main and dev share the same history (e.g. hotfixes
    // done on main) and the next release does not replay already released commits
    console.log('Merging the latest main into the release candidate branch…')
    await runCommand(`git merge ${PRODUCTION_BRANCH_NAME} --no-edit`).catch(async () => {
      await inquirer.prompt([
        {
          type: 'confirm',
          name: 'value',
          message:
            'Looks like there are merge conflicts. Resolve them in another terminal, commit the merge (git commit --no-edit) and press enter to continue',
        },
      ])
    })

    await runCommand(`git checkout ${branchName}`)
    await runCommand(`git reset --hard ${TEMP_BRANCH_NAME}`)
    await runCommand(`git push origin ${branchName} --force --no-verify`)

    if (shouldGenerateBuild) {
      // The `v<version>-rc` tag triggers the CircleCI release candidate build. It is moved on every run, so the build
      // always points to the latest release candidate
      const tagName = `v${version}-rc`
      await runCommand(`git tag -f ${tagName} ${branchName}`)
      await runCommand(`git push origin ${tagName} --force --no-verify`)

      console.log(
        `Release candidate ${version} pushed. The builds will be available as artifacts of the CircleCI jobs.`
      )
    } else {
      console.log(`Release candidate ${version} pushed without generating the build.`)
    }

    console.log('Everything is ready! Cleaning up…')
    await exit(0, branchName, false)
  } catch (error) {
    console.error('\nAn error occurred:\n')
    console.error(error)
    await exit(1, branchName, true)
  }
}

process.on('SIGINT', async () => {})

main()
