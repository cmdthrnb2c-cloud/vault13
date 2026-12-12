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

Before deploying the updated checkout, apply `supabase/migrations/20261019000000_preorder_checkout.sql` to the existing Supabase project. It adds payment and fulfillment fields to the current `orders` table and installs the server-only stock/payment confirmation function; it does not replace product, order, or image storage.

Configure these server environment variables:

- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for the existing storefront and product image upload.
- `SUPABASE_SERVICE_ROLE_KEY` for protected server-side product, order, stock, and payment operations. Keep this value private and do not prefix it with `NEXT_PUBLIC_`.
- `ADMIN_PASSWORD` and a long random `ADMIN_SESSION_SECRET` for the admin login and signed, HTTP-only session.
- `QPAY_CLIENT_ID`, `QPAY_CLIENT_SECRET`, and `QPAY_INVOICE_CODE` for QPay invoices and server-side payment verification.

Existing orders receive the migration's conservative `PENDING` payment status. The previous schema did not save QPay invoice IDs, so verify historical payments in QPay and reconcile those records manually before treating them as confirmed. Preorder arrivals past the nine-day estimate are highlighted in admin. This project currently has no customer notification mechanism, so overdue alerts are admin-only.

## Instagram bot

The shop pages stay as they are. The bot answers Instagram messages and comments. Conversations and recent comments are at `/admin/instagram`.

Set these on Vercel, and do not commit them:

- `META_APP_SECRET` — proves a webhook came from Meta.
- `META_APP_ID` — required for safely distinguishing this app's own echoes from a human reply. Set the exact Meta app id; ambiguous echoes are ignored rather than pausing a chat accidentally.
- `INSTAGRAM_VERIFY_TOKEN` — a long random string you also type into the Meta webhook form.
- `INSTAGRAM_ACCESS_TOKEN` — a Page token that can send Instagram messages.
- `INSTAGRAM_BUSINESS_ACCOUNT_ID` — the numeric Instagram professional account id.
- `AI_API_KEY` — optional. Without it, the bot still answers from the Supabase catalog and `lib/instagram/faq.ts`. With it, the model classifies unclear messages using the last few turns and may rephrase a reply the server already wrote. A rephrase that adds a number, a price, or a new claim is thrown away.
- `AI_PROVIDER` — optional. `openai` by default. Set `none` to ignore `AI_API_KEY`.
- `AI_BASE_URL` and `AI_MODEL` — optional. OpenAI defaults to `https://api.openai.com/v1` and `gpt-4o-mini`. Set `AI_PROVIDER=grok` or `AI_PROVIDER=xai` to use xAI; its text defaults are `https://api.x.ai/v1` and `grok-3-mini`.
- `AI_VISION_MODEL` — optional. A customer photo is matched to the in-stock watches with this model. When it is unset and the chat model already accepts images (`gpt-4o`, `gpt-4o-mini`, `gpt-4.1`, `gpt-5`, `grok-4.7`, or a model name containing `vision`), that chat model is used. `grok-3-mini` does not accept images. On xAI (`AI_PROVIDER=xai` or `grok`) an unset `AI_VISION_MODEL` therefore defaults to `grok-4.7`, using `AI_API_KEY` and the xAI base URL. Railway does not need a new variable for photo recognition. Set `AI_VISION_MODEL` only to override that default.
- `AI_VISION_API_KEY` — optional. Defaults to `AI_API_KEY`. Set it when the vision model uses a different account. Do not commit the key.
- `AI_VISION_BASE_URL` — optional. Defaults to `AI_BASE_URL`, or to the chat provider's base URL. Set `https://api.openai.com/v1` when chat uses xAI and the vision model is OpenAI.

The live bot runs on Railway from `main`. Set the same variables there, not only on Vercel. An OpenAI-compatible example:

```
AI_PROVIDER=openai
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o-mini
AI_API_KEY=sk-replace-me
```

Another host that speaks the OpenAI chat-completions API uses its own base URL and model name, with the same `AI_API_KEY` variable. Leave `AI_API_KEY` empty and the rule-based replies stay in place. Delivery, materials, payment, warranty, and the warm quality reply are edited in `lib/instagram/faq.ts`. Authenticity is still handed to the owner. A general quality question uses the owner's wording about 904L stainless steel, a sapphire crystal, and automatic or quartz. A named watch uses that tone, adds the movement only when the catalog states it, and asks one short question. Warranty is 1 year on the movement and 1 year on the battery. A return or exchange is only within 7 days, and only while the seal and the strap's protective cover are intact.

- `OWNER_INSTAGRAM_USER_ID` — the numeric Instagram-scoped id of the owner's personal account. The bot DMs this id when it hands a chat over.
- `VAULT13_SITE_URL` — optional public site address, used as the link inside that DM and as the origin for watch reference photos. Example: `https://vault13-six.vercel.app`.
- `WATCH_REF_BASE_URL` — optional. Public `https` origin for `/watch-refs/` photos sent to the vision model. Defaults to `VAULT13_SITE_URL`, then `NEXT_PUBLIC_SITE_URL`. xAI must be able to download those URLs within 5 seconds. If none of these is an `https` origin, the bot embeds the JPEGs as base64 instead.
- `INSTAGRAM_HUMAN_AGENT` — set to `true` only after Meta approves the Human Agent feature. It lets a handoff DM and a late manual reply go out for up to 7 days. Leave it unset until then.
- `INSTAGRAM_PUBLIC_PRICE` — optional. `true` by default, so a public comment reply can include the price. Set `false` to keep the price only in the private DM.
- `PAYMENT_ACCOUNT_NUMBER` — optional. Defaults to `340005005048408917`.
- `PAYMENT_ACCOUNT_NAME` — optional. Defaults to `Мөнх-Очир Санж`.
- `PAYMENT_BANK_NAME` — optional. Defaults to `Хаан банк`.

Website orders pay with QPay at `https://vault13-six.vercel.app/watches`. A regular delivery by the delivery company is free in Ulaanbaatar the same day and requires prepayment to that account. Express delivery is 15,000₮ by the owner, from 30 minutes to 2 hours, and is paid after delivery with no prepayment. A chat order asks which one, then the confirmation repeats only that payment. Countryside orders go by intercity vehicle. There is no physical shop: customers may look in front of School 5’s road, and should call 97078707 before coming.

Run these in the Supabase SQL editor, in order, after the checkout and color/size scripts the site already uses:

1. `supabase/migrations/20261205140000_instagram_bot.sql`
2. `supabase/migrations/20261205160000_instagram_handoff.sql`
3. `supabase/migrations/20261205170000_instagram_comments.sql`
4. `supabase/migrations/20261208120000_instagram_message_product.sql`
5. `supabase/migrations/20261210120000_instagram_conversation_context.sql`
6. `supabase/migrations/20261212150000_instagram_human_reply_pause.sql`

The second file only adds handoff columns. The third only adds a table of comment ids so a repeated delivery does not reply twice. The fifth adds structured context; the sixth adds a timed pause after an owner reply.

To find the personal account id: message the business Instagram from the personal account, open `/admin/instagram`, and copy the sender id shown there into `OWNER_INSTAGRAM_USER_ID`. Send that personal message at least once every 24 hours so the handoff DM can be delivered. If the window is closed, the chat still appears at the top of `/admin/instagram` until you press “Бот үргэлжлүүлнэ”.

The bot reads product prices and inventory from Supabase `products` first. When the asked watch is one of the in-stock models in `lib/instagram/store-facts.ts` and Supabase has no row, or that row has no price, it uses the owner-approved price. A Supabase row that is in stock wins, including its price. Rolex Yacht-Master, a Tissot PRX in rose gold or quartz, and other colors or models are not quoted and are not called in stock. The bot asks staff to take the chat and tells the customer the piece can be brought in on order, with no price, stock count, or arrival date. An Instagram image attachment is matched against reference photos in `public/watch-refs/` and the visual descriptions in `lib/instagram/store-facts.ts`. The vision call first reads the brand, then compares the customer photo with that brand's reference images, including boxed, in-hand, and website photos. A clear dial and bezel match is priced. If the brand is clear but two variants are equally likely, the bot names those two and asks which one. An unclear photo asks for the model name and does not guess a price. A photo that is clearly some other watch uses the same staff handoff. Store FAQ replies are defined in `lib/instagram/faq.ts`; unsupported warranty, authenticity, and water-resistance details are not guessed. `lib/instagram/store-facts.ts` also contains product aliases.

In the Meta app, request `instagram_business_manage_messages` (or `instagram_manage_messages`) and `instagram_business_manage_comments` (or `instagram_manage_comments`). Point the webhook to `https://<the-site>/api/instagram/webhook`, subscribe to both `messages` and `comments`, and use the same verify token. Product photos are sent only when the product row already stores a public `https` link. A comment gets a short public reply and the full answer in a private DM. Comments that are only emojis or @mentions are ignored. Comments from the business account itself are ignored.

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
