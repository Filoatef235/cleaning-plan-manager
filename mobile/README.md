# Mobile app

The mobile client is an Expo application using React Native and TypeScript.

## Setup

From this folder, run `npm install --workspaces=false`. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL` to the backend address reachable from the phone. The active Wi-Fi address on the development computer is `http://192.168.1.3:3000`.

## Start

From the repository root, run `npm run dev:mobile`. Open the QR code with Expo Go on the Android phone. Keep the phone and computer on the same network, and start the backend separately so the app can reach port 3000.

## Environment

Only public runtime configuration belongs in EXPO_PUBLIC_ variables. Never put service role keys or other server secrets in the mobile app.

## Checks

Run `npm test --prefix mobile --workspaces=false` and `npm run typecheck --prefix mobile --workspaces=false` from the repository root.
