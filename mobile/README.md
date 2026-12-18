# Mobile app

The mobile client is an Expo application using React Native and TypeScript.

## Setup

From this folder, run `npm install --workspaces=false`. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL` to the backend address reachable from the phone, using the computer's current LAN address and port `3000`. The computer and phone must be able to reach each other over the network.

## Start

From the repository root, run `npm run dev:mobile`. Open the QR code with Expo Go on the Android phone. Keep the phone and computer on the same network, and start the backend separately so the app can reach port 3000.

## Environment

Only public runtime configuration belongs in `EXPO_PUBLIC_` variables. Never put service role keys or other server secrets in the mobile app.

Scans are stored in a local SQLite queue until the backend confirms they have synchronized. Queue items are scoped to the signed-in user, so one account does not see another account's pending scans on a shared device. Older queued items created before user scoping have no recoverable owner; the first account to open the updated app claims them. Open the updated app first with the account that created those pending scans.

The assigned-room list refreshes when the app returns to the foreground and periodically while it is open, so room and schedule changes made in the dashboard appear without a manual refresh.

Choose Light or Dark on the sign-in screen or in Profile → Appearance. The selected theme is saved on the device and applies to the rooms, scan, history, profile, and account screens.

## Checks

Run `npm test --prefix mobile --workspaces=false` and `npm run typecheck --prefix mobile --workspaces=false` from the repository root.
