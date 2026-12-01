# Neon Wallet Desktop

**Our New Neon Wallet Desktop** is a fast, secure, and user-friendly cryptocurrency wallet, designed to empower users with an enhanced experience for managing their digital assets across multiple blockchains.

## Features

- **Ethereum & NEO X Support**: Manage both Ethereum and NEO assets seamlessly within the same wallet.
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

This project uses a [Claude Code](https://claude.ai/code) skill to review the branch changes following the team review patterns.

**Prerequisites**
- Claude Code CLI installed and authenticated

**Running the review**

```bash
npm run code-review
```

It opens an interactive session that shows every finding with the problem and the proposed solution.

The review fetches and compares the branch against `origin/dev` and runs `npm run build`, so it can take a few minutes. Code is only changed when you ask for it in the session, except for the ESLint/Prettier style fixes applied by `npm run build`.
