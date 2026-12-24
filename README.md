# Studio Command Center

A private command center for Aayam's Astro portfolio with six modules (Tasks, Goals, Plans, Money, Prospects, Approvals) and PWA support.

## Important Security Note

⚠️ **IMPORTANT: GitHub PAT Revocation Required**

The development of this project required a GitHub Personal Access Token (PAT) with `repo` scope. This token has been exposed and must be **revoked immediately** on GitHub to prevent unauthorized access to repositories.

**Steps to revoke:**

1. Go to your GitHub account settings
2. Navigate to "Developer settings" > "Fine-grained tokens" or "Tokens (classic)"
3. Find the token used for this project (likely named "Studio Command Center" or similar)
4. Click "Revoke" or "Delete" to remove the token
5. Update any references to the token in your code or configuration

**After revocation:**
- The application will continue to work with your existing Supabase authentication
- No further GitHub API access will be possible from this token
- Ensure all GitHub-related functionality in the app continues to work with your new authentication method

## Setup

See [SETUP.md](SETUP.md) for detailed installation instructions.

## Features

- Six modules: Tasks, Goals, Plans, Money, Prospects, Approvals
- PWA support with phone-first UI
- Dark/gold theme
- GitHub-only sign-in
- Single Supabase project as source of truth
- Seamless integration with existing Astro portfolio

## Development

- Use `npm run dev --background` to start the development server
- Background mode keeps the server running while you work
- Use `npm run dev:stop` to stop the server
- Tests can be run with `npm test`

## Documentation

- [SETUP.md](SETUP.md) - Installation and setup guide
- [SETUP.md](SETUP.md) - Environment variable configuration