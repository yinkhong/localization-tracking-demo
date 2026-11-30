# Production Workspace staging

This branch tests email and password sign-in against the tracker’s sample profiles. The server assigns the profile and role after login. The tracker still uses synthetic records and browser-local changes, with separate browser storage for each profile. Use sample data only. Production use requires a shared database, server-side record permissions, and an account lifecycle for onboarding and recovery.

## Run on a workstation

Use Node.js 24 or later. Install dependencies and build from this branch.

```sh
npm ci
npm run build
```

Provision a sign-in email for an existing sample profile. Available profiles are Alex (Manager), Jordan (Team lead), Morgan (PM), and Taylor (Operator). Choose a unique password of 12–128 characters. The following PowerShell 7 commands prompt without displaying the password.

```powershell
$env:STAGING_PASSWORD = Read-Host 'Temporary staging password' -MaskInput
try { node staging-server.mjs provision Taylor 'your-test-email@example.com' }
finally { Remove-Item Env:STAGING_PASSWORD }
node staging-server.mjs
```

Open http://127.0.0.1:4173 and sign in with that email. Repeating provisioning for a profile replaces its credentials and revokes its existing sessions. The server stores salted password hashes and session records in `.staging/auth.sqlite`. Set `AUTH_DB` to a private persistent path if needed.

## Host staging on Azure

Run the same server under a dedicated service account on the Azure VM. Put it behind an HTTPS reverse proxy on a separate staging hostname with company network access. Set `APP_ORIGIN` to that HTTPS origin and proxy to `127.0.0.1:4173` (or the configured `PORT`). The proxy should rate-limit login traffic as appropriate for the pilot. Keep the authentication database outside the public web root. This branch needs a running server. GitHub Pages is used by the existing static demo on `main`.
