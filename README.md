This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Supabase setup

The app uses Supabase Auth for email/password sign-up and login. Local credentials are read from `.env.local` using `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`; configure the same variables in the deployment environment.

Account recovery also requires these server-only Brevo variables in `.env.local` and the deployment environment:

```text
BREVO_API_KEY=your-brevo-api-key
BREVO_SENDER_EMAIL=verified-sender@example.com
BREVO_SENDER_NAME=RTR Network
```

Recovery validates `profiles.email` and `profiles.date_of_birth`, stores a six-digit code in `profiles.recovery_code`, and sends it through Brevo's transactional email API. Never expose `BREVO_API_KEY` with a `NEXT_PUBLIC_` prefix.

## UI translations

The searchable language picker includes 250 language and regional-code options. Set the server-only `GOOGLE_TRANSLATE_API_KEY` in `.env.local` and the deployment environment to use Google Cloud Translation; enable the Cloud Translation API and billing for that project. Restrict the key to the Translation API and configure project quotas. Never expose this key with a `NEXT_PUBLIC_` prefix. Without the key, the app uses the existing MyMemory fallback, whose language coverage and free quota are limited.

Only approved static UI labels are sent to translation providers. User names, email addresses, wallet addresses, and other dynamic profile values are excluded.

Fiat withdrawal checkout requires server-only `MELD_SECRET_KEY` and `MELD_PUBLIC_KEY` variables. The checkout URL is minted by Meld on demand; the API secret must never be exposed to the browser. `MELD_API_BASE_URL` defaults to `https://api.meld.io` and can be set to `https://api-sb.meld.io` for sandbox. If Meld returns a custom checkout domain, set its hostname in `MELD_CHECKOUT_HOST`.

The token converter uses the token list and wallet execution provided by Reown AppKit. Its native swap view handles quote review, approvals, and transaction execution using the connected wallet.

Before testing activations, run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL Editor. It adds `claimed_balance` and `mining_accrued_at` to `profiles`, creates the `booster_activations` table and the `claim_mining_accrual` RPC, and migrates existing mining balances into the profile columns. Each purchase creates a separate node instance, including repeat purchases of the same tier. The free node is persisted for 24 hours and paid tiers for 30 days. The dashboard claims elapsed earnings atomically from the database, including earnings up to each node's expiration, then displays a live client-side ticker from the returned checkpoint.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
