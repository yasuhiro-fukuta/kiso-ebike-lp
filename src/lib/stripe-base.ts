/** Stripe API base. Tests point it at a local fake (STRIPE_API_BASE); real runs use Stripe. */
export const stripeBase = () => process.env.STRIPE_API_BASE || "https://api.stripe.com/v1";
