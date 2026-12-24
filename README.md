# Neon Wallet Desktop

**Our New Neon Wallet Desktop** is a fast, secure, and user-friendly cryptocurrency wallet, designed to empower users with an enhanced experience for managing their digital assets across multiple blockchains.

## Features

- **Multi-Blockchain Support**: Manage Neo 3, Neo X, Bitcoin, Solana, Stellar, Ethereum and EVM (Polygon, Base and Arbitrum) assets seamlessly within the same wallet. Neo Legacy is no longer supported.
- **New Product Design**: Enjoy a fresh, modern design focused on usability and aesthetics.
- **Common Platform Code**: Unified codebase across all supported platforms, ensuring consistent performance and faster updates.
- **Multi-Wallet Architecture**: Easily manage multiple wallets from a single interface, perfect for users with diverse asset portfolios.
- **Enhanced Interface Customization**: Tailor your wallet experience with customizable themes and layouts.
- **Global Login**: Securely log in to all your wallets with a single global login, simplifying access and management.
- **Account Import Scanning**: Effortlessly import accounts from various sources with our smart scanning feature.
- **Improved WalletConnect Experience**: A more seamless and reliable integration with WalletConnect, enhancing your interaction with decentralized applications.

## Getting Started

### Installation

1. **Download the latest release** from the [Releases](https://github.com/CityOfZion/neon-wallet-desktop/releases/latest) page.
2. **Install** the application on your platform:
   - **Windows**: Download the `.exe` installer and follow the installation wizard.
   - **macOS**: Download the `.dmg` file, open it, and drag Neon to your Applications folder (this is an universal build, compatible with both Intel and ARM devices).
   - **Linux**: Download the `.deb` or `.AppImage` installer and follow the installation wizard.

## Roadmap
We are continuously working to improve Neon Wallet. Check out our [Roadmap](https://medium.com/proof-of-working/coz-presents-the-neon-wallet-roadmap-0a092742709e) for upcoming features and enhancements.


## Community and Support
Join our community to stay updated with the latest news and developments:

[Discord](https://discord.gg/M7jGtEpjH4) - For support and community engagement.


## Technologies Used
- **React**
- **TypeScript**
- **Electron**

## Environment Configuration

Create a `.env` file in the project root with the following variables:

```env
VITE_SENTRY_DSN=your-sentry-dsn

VITE_MERCURYO_WIDGET_ID=your-mercuryo-widget-id

VITE_GA_MEASUREMENT_ID=your-google-analytics-measurement-id
VITE_GA_API_SECRET=your-google-analytics-api-secret

VITE_CRISP_WEBSITE_ID=your-crisp-website-id

VITE_WALLET_CONNECT_PROJECT_ID=your-reown-project-id
```

## Translation

This project uses a [Claude Code](https://claude.ai/code) skill to keep all locale files up-to-date.

**Prerequisites**
- Claude Code CLI installed and authenticated

**Running translations**

After modifying English locale files in `src/shared/locales/en/`, run:

```bash
npm run translate
```

The skill detects changed keys via `git diff`, then translates additions, updates, and deletions into all supported languages (`de`, `pt-br`, `zh`, `zh-Hant`).

**Important**
- Only modify files in the `en/` locale directory — other language files are managed automatically
- Commit your English changes before running the script (it will refuse to run if non-English locales have uncommitted changes)

## Code review

Every push to a non-draft pull request runs the `Code review` GitHub Actions workflow, which uses a [Claude Code](https://claude.ai/code) skill (`.claude/skills/code-review/SKILL.md`) to review the changes following the team review patterns.

The review is a single PR comment by `github-actions[bot]` with a checklist of findings grouped by severity (🔴 blocking, 🟠 important, 🟡 nit, 💡 suggestion), each with the problem and the proposed solution. On every new push the same comment is updated:
- New findings are added to the list
- Fixed findings are checked and crossed off
- Findings you check by hand (dismissed after discussing them) are kept and not raised again

**Setup**
- Run `claude setup-token` locally, logged in with a Claude subscription account (Pro, Max, Team or Enterprise), to generate an OAuth token valid for one year
- Add it as the `CLAUDE_CODE_OAUTH_TOKEN` secret to the repository (Settings → Secrets and variables → Actions)
- The reviews use the subscription's usage limits, so there are no API costs; generate a new token when it expires
- Pull requests from forks are not reviewed, because they cannot access the secret
