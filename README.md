# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

## Setup

This app authenticates with the YouTube Data API via Google OAuth, so it needs a Google Cloud OAuth client to run.

1. In the [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create an OAuth 2.0 Client ID (type: Web application) with access to the YouTube Data API.
2. Copy `client_secrets.example.json` to `client_secrets.json` and fill in your `client_id` and `client_secret`.
3. `client_secrets.json` is gitignored and must never be committed — it contains credentials tied to your Google Cloud project.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
