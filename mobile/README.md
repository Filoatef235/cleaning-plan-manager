# Mobile app

The mobile client is an Expo application using React Native and TypeScript.

## Setup

From the repository root, run npm install. Copy .env.example to .env and set EXPO_PUBLIC_API_URL to the backend address reachable from the phone.

## Start

Run npm run dev:mobile from the repository root, then open the QR code with Expo Go on the Android phone. Keep the phone and computer on the same network.

## Environment

Only public runtime configuration belongs in EXPO_PUBLIC_ variables. Never put service role keys or other server secrets in the mobile app.
