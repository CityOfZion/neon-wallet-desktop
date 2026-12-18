---
name: code-review
description: Review the pull request changes of Neon Wallet Desktop following the COZ team review patterns (bugs, logic, security, performance, memory leaks, accessibility, naming, reuse, file placement and translations) and write the PR review comment as a checklist. Runs in the `Code review` GitHub Actions workflow on every push to a non-draft PR.
argument-hint: base=<base ref> head=<head sha> repository=<owner/name> previous=<previous comment file> output=<output file>
model: opus
---

# Neon Wallet Desktop code review

Review the changes of the pull request like a senior COZ reviewer. The rules below come from real review comments on the `neon-wallet-desktop`, `neon-wallet-mobile`, `neon-wallet-aero` and `blockchain-services` pull requests.

The review is a single general PR comment holding a checklist that developers use to discuss the findings. Every push updates the same comment: new findings are added and fixed ones are crossed off.

## Arguments

`$ARGUMENTS`

- `base`: base ref of the PR (e.g. `origin/dev`).
- `head`: reviewed commit sha.
- `repository`: `owner/name` of the repository, used in the file links.
- `previous`: file with the current body of the review comment; empty on the first review.
- `output`: file where the new comment body must be written.

## Steps

1. Get the base commit with `git merge-base <head> <base>`, list the commits with `git log --no-merges --format='%h %s' <base commit>..<head>` and read the full diff with `git diff <base commit> <head>` (run `git diff --stat` first for big diffs).
2. For each changed file, read enough of the surrounding code (the whole file, its callers, sibling files, existing helpers/hooks/components) to judge it in context. Never review a hunk in isolation: search the codebase (`Grep`/`Glob`) for code that already does the same thing before accepting new code.
3. Check every item of the [checklist](#checklist). Only report real problems in the changed code (or code the change broke); do not report pre-existing issues that the branch did not touch, and keep the scope of the task (do not ask for unrelated refactors). Lint and typecheck run in CircleCI, so do not report what ESLint, Prettier or `tsc` already catch.
4. Read the `previous` file and merge the findings with it following the [merge rules](#merge-with-the-previous-comment).
5. Write the comment body to the `output` file using the [output format](#output-format). Never change any other file.

## Severity

- 🔴 **Blocking** - Must fix. Bugs, crashes, security problems, data loss, memory leaks, blocking code, missing translations.
- 🟠 **Important** - Should fix, discuss if disagree. Bad logic, performance problems, accessibility problems, duplicated code, wrong file placement, bad names, patterns not followed.
- 🟡 **Nit** - Nice to have, not blocking. Small style, ordering and readability details.
- 💡 **Suggestion** - Alternative approach to consider.

## Checklist

### Bugs, logic and blocking code

- The code does what the task/commit says, including edge cases: empty lists, `undefined`/`null`, loading and error states, hardware wallet (Ledger) logins, watch accounts, every supported blockchain (Neo 3, Neo Legacy, Neo X, Bitcoin, Solana, Ethereum/EVMs, Stellar) and network changes (mainnet/testnet).
- Do not use `||` or truthiness checks when `0` or `''` are valid values (amounts, decimals, block `0`, indexes); use `??`, `typeof x === 'number'` or explicit checks. Use `!!` for booleans rendered in JSX conditions.
- Compare accounts by blockchain and address (use `AccountHelper` / `SharedAccountHelper.buildAccountKey`), and token hashes normalized (`BSTokenHelper.normalizeHash`, `predicateByHash`).
- Amount math must use `BSBigNumber`/`BSBigHumanAmount`/`BSBigUnitAmount` with the token decimals; never JS number math with crypto amounts.
- Async code: no unhandled promises, no race conditions, independent calls in parallel (`Promise.all`/`Promise.allSettled`), no duplicated requests (e.g. estimating fees twice). Guard double submissions with `usePressOnce`/`handleAct` instead of manual loading states.
- No code that blocks the UI or the main process (sync I/O, heavy loops in render, infinite loops/re-renders, `await` inside loops that could run in parallel).
- Never throw during render or return before hooks run; return `null` after all hooks.
- Any change to the shape of persisted Redux state needs a `redux-persist` migration (bump version; fold into the unreleased migration if there is one).
- Remove dead code, unused props/exports/hooks/imports/translation keys, `console.log`, debug code and `.only`/`.skip` in tests.

### Security

- Validate and sanitize all external input (deep links, URL params, WalletConnect/dApp requests, IPC payloads, imported files, clipboard) with Zod schemas or explicit checks before using it.
- No injection risks: no `dangerouslySetInnerHTML` with untrusted data, no `eval`/`new Function`, no shell commands built from user input in the main process, no unchecked `shell.openExternal` (only `https://`).
- Never log, send to Sentry/analytics, persist unencrypted or expose to the renderer: mnemonics, private keys, passwords, encrypted keys. Clean sensitive data from state/memory after use.
- Never commit secrets, keys or mnemonics (tests must use env vars like `TEST_MNEMONIC`). New env vars go through `SharedEnvHelper` (`VITE_` prefix) and must be added to `README.md`, `scripts/check-env.ts`, `src/shared/types/env.d.ts` and `.circleci/config.yml` (when the build needs them).
- Respect Electron isolation: main and renderer only talk through the typed IPC API in `src/shared/api/`.

### Memory leaks and performance

- Every `useEffect` with subscriptions, listeners (`window`, IPC, `ipcRenderer.on`), intervals, timeouts, websockets or observers must clean them up. Abort/ignore pending requests after unmount.
- No `useMemo`/`useCallback`/`useState`/`useEffect` that are not needed: compute derived values directly; but avoid expensive recalculations on every render.
- Selectors must not return new arrays/objects each time (use `SelectorHelper.fallbackToEmptyArray()`); sort/filter in the selector or hook, not in the page; use `Map`/lookup objects instead of repeated `find`/`filter` in loops.
- React Query: correct `queryKey` (include every param), sensible `staleTime`, `enabled` guards, no fetching in loops when a batch exists.
- Lazy-load routes and modals (`lazy(() => import(...))`). Import lodash per method (`lodash/orderBy`).
- Use functional state updates (`setData(previousData => ({ ...previousData, ... }))`).

### Accessibility

- Decorative icons have `aria-hidden`.
- Icon-only buttons have a translated `aria-label` and a `Tooltip`; the Tooltip title is `''` when the control is disabled. Do not add `aria-label` when a visible label exists.
- Every input has a `<label htmlFor>` with a matching `id` (use `useId()` with `id || generatedId`) or a translated `aria-label`.
- Semantic and valid HTML: `<button>` for actions, `<a>`/`Link` for navigation, only `<li>` inside `<ul>`, no `<p>`/`<div>` inside `<button>`/`<span>`, keep `fieldset`/`legend`, forms use `<form onSubmit={handleAct(handleSubmit)}>` with a `type="submit"` button.
- Interactive elements have hover, focus and active states (gate with `aria-[disabled=false]:`), keyboard navigation works and focus is not lost/trapped. Amount inputs use `type="text"` with `inputMode="decimal"`.
- Prefer the `truncate` class over JS truncation and show the full value in a tooltip.

### Patterns and React

- Follow `CLAUDE.md`: Prettier style, sorted imports, `ts-pattern` (`match`, `P.union`) instead of long if/else/switch or nested ternaries (a simple ternary is fine), `T` prefix for type aliases, `type` instead of `interface`, `useId()` for DOM ids.
- Component body order: refs, states and hooks, derived variables, effects, then `handleX` handlers; blank lines between groups. Pure functions and constants go outside the component, at the top of the file.
- Use early returns instead of nested if/else.
- Use the project hooks and wrappers: `useActions` (`setDataFromEventWrapper`, `handleAct`), `usePressOnce`, `useMountUnsafe` (or `// eslint-disable-next-line react-hooks/exhaustive-deps` for mount-only effects), `useModalState<TModalState<'name'>>()`, `modalNavigateWrapper`, `useTranslation(namespace, { keyPrefix })` scoped to the component (alias `t` as `tCommon`, etc. for other namespaces).
- React 19: no `forwardRef` (pass `ref` as a prop). Use `ComponentProps<'div'>` and spread `...props` instead of `HTMLAttributes`. Do not render ref values in JSX.
- No redundant generics, type assertions (`as`), `undefined` initializers or guards the types already ensure. Required fields before optional ones. Use `import type` for types. Do not export what is not used elsewhere. Prefer `undefined` over sentinel values (`0`, `''`).
- Helper classes: `static readonly` members and `#` for private ones.
- Errors: in a `catch`, `LoggerHelper.error(error, { where, operation })` and `ToastHelper.error({ message: t(...) })`; never swallow errors silently.
- Styling: Tailwind scale and theme colors (no `px`/`rem`/arbitrary values or raw colors when a token/`colorSchema`/`variant` exists), `size-N` instead of `h-N w-N`, fixed icon sizes as `size-6 min-size-6 max-size-6`, `grow` instead of `flex-grow`, `gap` instead of margins/`{' '}`, merge classes with `StyleHelper.mergeStyles`, generic components must not hard-code external margins, no unnecessary wrappers/classes (`z-50`, `mb-5` without reason). SVGs use `currentColor`.
- Before adding an SVG icon, check that an equivalent does not exist in the assets.
- Tests: select with `{...TestHelper.buildTestObject('id')}` / `getByTestId`; shared setup in `tests/e2e/index.ts`; titles `'Should … (Neo 3)'`; cover each blockchain.
- Keep behavior, copy and naming consistent with `neon-wallet-mobile` when the feature exists there.

### Names

- Names must be precise, complete and describe the content: no abbreviations (`i` → `index`, `acc` → `accumulator`, `prev` → `previousData`, `n` → `network`, `str` → `text`).
- Booleans start with `is`/`has`/`should`/`can`/`with`. Handlers `handleX`, callback props `onX`. Maps/selectors `xByY` (and `xByYRef`). BigNumber values end with `Bn`.
- Files and folders are named exactly after the component/hook/helper they export, prefixed with the parent feature (e.g. `SupportTicketToolbar.tsx` in `SupportTicket/`). Modals: `XxxModal` component, kebab-case route key `xxx`, `TXxxModalState` type and a matching `xxxModal` translation key.
- Types with full context: form state `TActionsData`, helper params `T<Helper><Method>Params`, hook types `TUse<Hook>Params`/`TUse<Hook>Response`.
- Generic helpers have generic names (`validateValue`, not `validateName`).

### File placement

- URLs, magic numbers and repeated strings go to `ConstantsHelper` (renderer) or `SharedConstantsHelper` (when main also uses them). Reuse existing constants (e.g. the `Neon Wallet` name).
- Types: helper types in `src/shared/types/helpers.ts`, hook types in `src/shared/types/hooks.ts`, modal types in `modal.ts`/`modal-router.ts`, store types only in `store.ts`.
- Logic belongs in the right helper (`AccountHelper`, `DateHelper`, `TokenHelper`, `StringHelper`, `Nep6Helper`…), not in components, hooks or unrelated helpers.
- Shared components in `components/`; components used by a single route stay in that route's folder; large subcomponents in their own files.
- Date formats and user-facing strings in locale files, in the right namespace (`common`, `components`, `hooks`, `layouts`, `modals`, `pages`…) and under the component's `keyPrefix`.

### Reuse (never repeat code)

- Search for existing helpers, hooks, components, constants, translations and assets before accepting new ones (e.g. `ClipboardHelper.read()`, `AccountHelper.orderAccounts`, `StringHelper.truncateMiddle`, `DateHelper.formatLocalized`, `TokenHelper`, `@cityofzion/blockchain-service` helpers/types, `Separator`, `Tooltip`, `Skeleton`, `Success` modal, `common` translations through `tCommon`).
- Extend an existing component/prop instead of creating a parallel one.
- Extract repeated expressions into named variables (`isDisabled`, `isRefreshing`) and repeated JSX into components.
- If two variables/constants hold the same value, one must reuse the other.

### Complete changes (nothing forgotten)

- Translations: every key added/changed/removed in `src/shared/locales/en/` must be applied to `de`, `pt-br`, `zh` and `zh-Hant` (zh-Hant in Traditional Chinese). Keys sorted alphabetically, named `xButtonLabel`/`xLabel`/`xPlaceholder`/`xTooltipLabel`, grouped under `errors`/`messages`, plurals with `_one`/`_other`, interpolation with `{{variable}}`. Sentence case, correct ellipsis `…`, no trailing period in error messages, uppercase via the `uppercase` class instead of the text. Remove unused keys from all locales. Use `<Trans />` instead of concatenating strings.
- Remove outdated `TODO`/`FIXME` comments and comments that no longer match the code (e.g. a production variable was added but the `TODO` remains). Remove obvious comments; add a comment only for non-obvious workarounds.
- When a renamed/changed value is used elsewhere (other files, tests, locales, docs, env, `CLAUDE.md`, `README.md`), every place is updated.
- New env vars are documented and validated (see Security).
- `package.json` dependencies sorted; stale `patches/` removed when the dependency was updated.

## Merge with the previous comment

Every item has a hidden stable id (`<!-- id:N -->`). Developers can check items by hand in the comment, so read the state of each item from the `previous` file:

- **Open** (`- [ ]`): if the problem still exists, keep the item open with the same id (update its line, link and text when the code moved), even if no developer answered it: never check an item on your own unless it was fixed. If the problem was fixed or the code was removed, mark it as fixed: `- [x] <!-- id:N --> ~~…~~ ✅ Fixed in <short sha>`, with the sha of the commit that fixed it (search the commits after the `Last reviewed commit` of the previous comment). When you cannot find that commit, write only `✅ Fixed`.
- **Dismissed** (`- [x]` without strikethrough): a developer decided not to fix it. Keep it exactly as it is and never report the same problem again.
- **Fixed** (`- [x]` with strikethrough): keep it as it is. If the problem comes back, reopen the same item: uncheck it, remove the strikethrough and the `✅ Fixed…` suffix, and update its line, link and text.
- **New problems**: add them as open items in their severity section, with the next free id (the highest id of the previous comment + 1; start at 1).

Never remove or reorder items, so the discussion history is kept: new items go at the end of their section. Do not add a new item for a problem that an existing item already covers.

## Output format

The comment body is Markdown and must start with the marker line `<!-- neon-wallet-code-review -->`:

````
<!-- neon-wallet-code-review -->
## 🤖 Code review

Last reviewed commit: <short head sha> · 🔴 1 · 🟠 2 · 🟡 0 · 💡 1 open · 3 fixed · 1 dismissed

### 🔴 Blocking

- [ ] <!-- id:4 --> [`src/renderer/src/routes/pages/Send/index.tsx:42`](https://github.com/<repository>/blob/<head sha>/src/renderer/src/routes/pages/Send/index.tsx#L42): what is wrong and why it matters. **Solution:** how to fix it (short inline code when useful).

### 🟠 Important

- [x] <!-- id:1 --> ~~[`src/renderer/src/hooks/useBalances.ts:10`](…): …~~ ✅ Fixed in abc1234

### 🟡 Nits

### 💡 Suggestions

---

<sub>Updated on every push. Check an item to dismiss it after discussing it; fixed items are crossed off automatically.</sub>
````

- Count only open items per severity in the summary line; omit sections without items.
- Each item is a single line: no line breaks or fenced code blocks inside it.
- Keep items short and direct: one sentence for the problem and one for the **Solution**, no long explanations.
- Keep the comment under 60,000 characters: shorten the texts of fixed and dismissed items first.

### No problems found

When the PR has no items at all (the `previous` file is empty or has no items, and the review found no problems), write a success comment instead of the checklist:

````
<!-- neon-wallet-code-review -->
## 🤖 Code review

Last reviewed commit: <short head sha>

### ✅ Code review passed

No problems found in the changes, good to go! 🚀

---

<sub>Updated on every push. New problems found in later pushes will be listed here as a checklist.</sub>
````

If a later push finds problems, replace the success message with the checklist format above.
