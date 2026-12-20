# embedded-checkout

This function is what lets DeployVet take card, Apple Pay, and Google Pay on the page.

The static site cannot create a Stripe Checkout Session by itself. GitHub Pages has no server, and the secret key must stay off the site.

## What it does

1. Calls the existing `create-checkout` function, so orders, prices, and fulfillment stay the same.
2. Reads that hosted Checkout Session with the Stripe secret key.
3. Creates a new Embedded Checkout Session for the same items and metadata.
4. Saves the new session id on `orders.stripe_session_id`, which the webhook already uses.
5. Expires the unused hosted session.
6. Returns `client_secret` to the browser. It never returns the secret key.

## Deploy

The function source is in this repo. It is not live until it is deployed to the DeployVet Supabase project. Until then, the site falls back to the current hosted Stripe Checkout so buyers can still pay.

```bash
supabase functions deploy embedded-checkout --project-ref xlbjkhhcaqqxdviagymp
```

The project already needs:

- `STRIPE_SECRET_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (provided by Supabase)
- `STRIPE_PUBLISHABLE_KEY` (optional if the site config already has the publishable key)

JWT verification can stay on. The site calls this function with the public anon key, same as `create-checkout`.

## Wallets on deployvet.com

Embedded Checkout shows Apple Pay and Google Pay only after `deployvet.com` is registered as a payment method domain in the Stripe Dashboard. Hosted Checkout did not need that step. Apple Pay on embedded Checkout needs Safari 17 or later.

Do not put `sk_` or `whsec_` values in this repository.
