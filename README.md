This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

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

## Commerce configuration

Before deploying the updated checkout, apply these SQL files in the Supabase SQL editor, in order:

1. `supabase/migrations/20261019000000_preorder_checkout.sql` — payment fields and the QPay confirmation function.
2. `supabase/20261124000000_product_variants.sql` and `supabase/20261124010000_variant_inventory.sql` if they are not already applied — color/size stock.
3. `supabase/migrations/20261205000000_inventory_orders.sql` — reserves stock inside a transaction when an order is created, restores it when an order is cancelled or a storefront reservation expires after 24 hours, records low-stock alerts, and locks admin table access with row level security.

The new migration does not replace the product or order tables. Prices stay in Mongolian tugrik (MNT).

After it runs:

- In Supabase, open Database → Publications → `supabase_realtime` and confirm `products`, `orders`, and `stock_notifications` are listed. The migration adds them when that publication already exists.
- Create the owner in Authentication → Users, then insert that user into `admin_users`:

```sql
insert into public.admin_users (user_id, email)
select id, email from auth.users where email = 'owner@example.com';
```

The shared admin password still works. The Supabase login is optional and is what lets the phone receive live order updates directly. Inventory changes stream with the public catalog key either way.

Low-stock rows are written to `stock_notifications`, and Postgres sends `pg_notify` on the `vault13_low_stock` channel. That is the hook for email or another notification later; nothing is emailed yet.

Configure these server environment variables:

- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for the existing storefront and product image upload.
- `SUPABASE_SERVICE_ROLE_KEY` for protected server-side product, order, stock, and payment operations. Keep this value private and do not prefix it with `NEXT_PUBLIC_`.
- `ADMIN_PASSWORD` and a long random `ADMIN_SESSION_SECRET` for the admin login and signed, HTTP-only session.
- `QPAY_CLIENT_ID`, `QPAY_CLIENT_SECRET`, and `QPAY_INVOICE_CODE` for QPay invoices and server-side payment verification.

Existing orders receive the migration's conservative `PENDING` payment status. The previous schema did not save QPay invoice IDs, so verify historical payments in QPay and reconcile those records manually before treating them as confirmed. Preorder arrivals past the nine-day estimate are highlighted in admin. This project currently has no customer notification mechanism, so overdue alerts are admin-only.

Paid orders that did not report an inventory shortage are marked as still holding stock, so cancelling them puts those units back. Orders that were flagged `inventory_issue` are not restocked automatically. A storefront checkout holds stock for 24 hours; cancelling it, or failing to create the QPay invoice, releases the units. Manual Instagram and Facebook orders hold stock until the order is cancelled. Moving a manual order forward from "төлбөр хүлээгдэж байна" records it as paid.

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
