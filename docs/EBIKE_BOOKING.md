# E-bike instant booking (/rental/book)

Flow: pick a date → live free bikes → name/email/spots → Stripe Checkout → /rental/booked (confirmed only when Stripe says paid) → confirmation email from Gmail (BCC to our own inbox).

Free bikes = fleet (src/app/ebike-booking.ts) − paid Stripe payments tagged service=ebike_rental (fully refunded ones excluded) − open Checkout Sessions from the last 30 minutes − manual holds (src/app/ebike-holds.ts).

Vercel environment variables (values live in Vercel only):
- STRIPE_SECRET_KEY — Beyond Nakasendo Tourism. Preview: sk_test_…, Production: live key.
- GMAIL_USER — sender address.
- GMAIL_APP_PASSWORD — Google app password for GMAIL_USER.
Without the Gmail pair the booking still works; only the email is skipped (Stripe still sends its receipt).
