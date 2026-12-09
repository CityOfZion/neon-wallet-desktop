import {
  DEVELOPMENT_BRANCH_NAME,
  getChangelogNote,
  getCurrentVersion,
  getProductionVersion,
  getReleaseCandidateBranchName,
  PRODUCTION_BRANCH_NAME,
  runCommand,
  verifyIfBranchIsDev,
  verifyIfGitIsClean,
  verifyRemoteBranchExists,
} from './utils'

async function main() {
  try {
    await verifyIfGitIsClean()
    await verifyIfBranchIsDev()

    await runCommand('git pull')
    await runCommand(`git fetch origin ${PRODUCTION_BRANCH_NAME}:${PRODUCTION_BRANCH_NAME}`)

    const productionVersion = await getProductionVersion()
    const currentVersion = await getCurrentVersion()

    const releaseCandidateBranchName = getReleaseCandidateBranchName(currentVersion)
    const releaseCandidateBranchExists = await verifyRemoteBranchExists(releaseCandidateBranchName)

    if (productionVersion === currentVersion || !releaseCandidateBranchExists) {
      console.log('You have to create a release candidate first. Run `npm run create-release:candidate`.')
      process.exit(0)
    }

    // The CI uses the changelog entry to build the GitHub release description
    const changelogNote = await getChangelogNote(currentVersion)
    if (!changelogNote) {
      console.log(
        `There is no changelog entry for version ${currentVersion}. Run \`npm run create-release:candidate\`.`
      )
      process.exit(0)
    }

    // The tag of a published release must never be moved
    const isDraftRelease = await runCommand(`gh release view v${currentVersion} --json isDraft --jq .isDraft`).catch(
      () => ''
    )
    if (isDraftRelease.trim() === 'false') {
      console.log(`The release v${currentVersion} is already published on GitHub.`)
      process.exit(0)
    }

    // Reuse the PR when the script runs again for the same version (e.g. after a fix in the release candidate)
    const existingPrUrl = await runCommand(`gh pr view ${releaseCandidateBranchName} --json url --jq .url`).catch(
      () => ''
    )

    if (existingPrUrl.trim()) {
      console.log(`PR already exists: ${existingPrUrl.trim()}`)
    } else {
      console.log('Creating the PR…')
      const prUrl = await runCommand(
        `gh pr create --base ${PRODUCTION_BRANCH_NAME} --head ${releaseCandidateBranchName} --body "" --title "Release ${currentVersion}"`
      )
      console.log(`PR created: ${prUrl.trim()}`)
    }

    // The tag triggers the CircleCI production build, which creates the GitHub release as a draft. It is moved when
    // the script runs again, so the CI recreates the draft with the latest build
    await runCommand(`git fetch origin ${releaseCandidateBranchName}`)

    const tagName = `v${currentVersion}`
    console.log(`Pushing the tag ${tagName}…`)
    await runCommand(`git tag -f ${tagName} origin/${releaseCandidateBranchName}`)
    await runCommand(`git push origin ${tagName} --force --no-verify`)

    console.log(`The CI is building the app. The draft release ${tagName} will be available on GitHub to be published.`)
  } catch (error) {
    console.error('\nAn error occurred:\n')
    console.error(error)
    await runCommand(`git checkout ${DEVELOPMENT_BRANCH_NAME}`).catch(() => {})
    process.exit(1)
  }
}

process.on('SIGINT', async () => {})

main()
