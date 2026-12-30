import { promisify } from "node:util";
import { execFile, execFileSync } from "node:child_process";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { toBotCatalog } from "@/lib/instagram/catalog";
import { prepareReview, reviewControl, reviewText } from "@/lib/instagram/order-review";

const root = path.resolve(__dirname, "..");
const database = "vault13_ig_bot_test";

function psqlEnvironment() {
  const configuredUrl = process.env.POSTGRES_TEST_DATABASE_URL?.trim();
  if (!configuredUrl) {
    throw new Error(
      "Missing POSTGRES_TEST_DATABASE_URL for the PostgreSQL integration test. Set it to a disposable database connection whose user can create and drop databases.",
    );
  }

  let connection: URL;
  try {
    connection = new URL(configuredUrl);
  } catch {
    throw new Error("POSTGRES_TEST_DATABASE_URL must be a valid PostgreSQL connection URL.");
  }
  if (!["postgres:", "postgresql:"].includes(connection.protocol) || !connection.hostname || !connection.username) {
    throw new Error("POSTGRES_TEST_DATABASE_URL must include a PostgreSQL scheme, host, and username.");
  }

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PGHOST: connection.hostname,
    PGPORT: connection.port || "5432",
    PGUSER: decodeURIComponent(connection.username),
    PGSSLMODE: connection.searchParams.get("sslmode") || "prefer",
  };
  delete env.POSTGRES_TEST_DATABASE_URL;
  delete env.PGHOSTADDR;
  delete env.PGPASSWORD;
  if (connection.password) env.PGPASSWORD = decodeURIComponent(connection.password);

  return env;
}

function psql(databaseName: string, args: string[]) {
  return execFileSync("psql", ["-d", databaseName, "-v", "ON_ERROR_STOP=1", ...args], {
    encoding: "utf8",
    cwd: root,
    env: psqlEnvironment(),
  });
}

function query(sql: string) {
  return psql(database, ["-t", "-A", "-c", sql]).trim();
}

function apply(file: string) {
  psql(database, ["-f", path.join(root, file)]);
}

describe("Instagram orders on the existing shop schema", () => {
  beforeAll(() => {
    psql("postgres", ["-c", `drop database if exists ${database}`]);
    psql("postgres", ["-c", `create database ${database}`]);
    apply("tests/bootstrap.sql");
    apply("supabase/migrations/20261019000000_preorder_checkout.sql");
    apply("supabase/20261124000000_product_variants.sql");
    apply("supabase/20261124010000_variant_inventory.sql");
    apply("supabase/v13-product-media-migration.sql");
    apply("supabase/migrations/20261205140000_instagram_bot.sql");
    apply("supabase/migrations/20261205160000_instagram_handoff.sql");
    apply("supabase/migrations/20261205170000_instagram_comments.sql");
    apply("supabase/migrations/20261208120000_instagram_message_product.sql");
    apply("supabase/migrations/20261210120000_instagram_conversation_context.sql");
    apply("supabase/migrations/20261212150000_instagram_human_reply_pause.sql");
    apply("supabase/migrations/20261229090000_instagram_order_review.sql");
  }, 20000);

  it("reads seeded products, saves one order, and does not deduct stock twice", () => {

    expect(query(`
      select column_name
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'ig_conversations'
        and column_name = 'context'
    `)).toBe("context");
    expect(query(`
      select column_name
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'ig_conversations'
        and column_name = 'human_paused_until'
    `)).toBe("human_paused_until");

    query(`
      insert into public.products (name, category, price, image, images, stock, availability, variants)
      values
        ('Vault GMT', 'WATCHES', '250000', 'https://cdn.example.com/gmt.jpg', '["https://cdn.example.com/gmt.jpg"]'::jsonb, 4, 'IN_STOCK', '[]'::jsonb),
        (
          'Washed Black Jacket',
          'CLOTHING',
          '180000',
          'https://cdn.example.com/jacket.jpg',
          '["https://cdn.example.com/jacket.jpg"]'::jsonb,
          2,
          'IN_STOCK',
          '[{"color":"Washed Black","images":["https://cdn.example.com/jacket-black.jpg"],"availability":"IN_STOCK","sizes":[{"size":"M","stock":2}]}]'::jsonb
        );
    `);

    const watch = query("select price::text || '|' || image || '|' || stock::text from public.products where name = 'Vault GMT'");
    expect(watch).toBe("250000|https://cdn.example.com/gmt.jpg|4");

    const first = query(`
      select public.create_vault13_instagram_order(
        'ig-draft:11111111-1111-1111-1111-111111111111',
        null,
        'Болд',
        '99112233',
        'БЗД 5',
        '[{"product_id":1,"name":"Vault GMT","quantity":1,"availability":"IN_STOCK","price":1}]'::jsonb,
        250000
      )::text
    `);
    expect(first).toContain('"duplicate": false');
    expect(first).toContain('"total": 250000');
    expect(query("select stock::text from public.products where id = 1")).toBe("3");
    expect(query("select (items->0->>'price') || '|' || payment_method from public.orders")).toBe("250000|INSTAGRAM");
    expect(query("select order_status || '|' || payment_status from public.orders where payment_method = 'INSTAGRAM' limit 1"))
      .toBe("Төлбөр хүлээгдэж байна|PENDING");

    const second = query(`
      select (public.create_vault13_instagram_order(
        'ig-draft:11111111-1111-1111-1111-111111111111',
        null,
        'Болд',
        '99112233',
        'БЗД 5',
        '[{"product_id":1,"quantity":1,"availability":"IN_STOCK"}]'::jsonb,
        250000
      ) ->> 'duplicate')
    `);
    expect(second).toBe("true");
    expect(query("select count(*)::text from public.orders")).toBe("1");
    expect(query("select stock::text from public.products where id = 1")).toBe("3");

    const variant = query(`
      select (public.create_vault13_instagram_order(
        'ig-draft:22222222-2222-2222-2222-222222222222',
        null,
        'Сараа',
        '88112233',
        'СБД 1',
        '[{"product_id":2,"quantity":1,"availability":"IN_STOCK","variant_color":"Washed Black","variant_size":"M"}]'::jsonb,
        180000
      ) ->> 'duplicate')
    `);
    expect(variant).toBe("false");
    expect(query(`
      select (sizes.value ->> 'stock')
        from public.products,
             jsonb_array_elements(variants) colors,
             jsonb_array_elements(colors.value -> 'sizes') sizes
       where products.id = 2
         and colors.value ->> 'color' = 'Washed Black'
         and sizes.value ->> 'size' = 'M'
    `)).toBe("1");

    const again = query(`
      select (public.create_vault13_instagram_order(
        'ig-draft:22222222-2222-2222-2222-222222222222',
        null,
        'Сараа',
        '88112233',
        'СБД 1',
        '[{"product_id":2,"quantity":1,"availability":"IN_STOCK","variant_color":"Washed Black","variant_size":"M"}]'::jsonb,
        180000
      ) ->> 'duplicate')
    `);
    expect(again).toBe("true");
    expect(query(`
      select (sizes.value ->> 'stock')
        from public.products,
             jsonb_array_elements(variants) colors,
             jsonb_array_elements(colors.value -> 'sizes') sizes
       where products.id = 2
         and sizes.value ->> 'size' = 'M'
    `)).toBe("1");
    expect(query("select count(*)::text from public.orders")).toBe("2");

    expect(() => query(`
      select public.create_vault13_instagram_order(
        'ig-draft:33333333-3333-3333-3333-333333333333',
        null,
        'Болд',
        '99112233',
        'БЗД 5',
        '[{"product_id":1,"quantity":99,"availability":"IN_STOCK"}]'::jsonb,
        24750000
      )
    `)).toThrow(/INSUFFICIENT_STOCK/);
    expect(query("select stock::text from public.products where id = 1")).toBe("3");
    expect(query("select count(*)::text from public.orders")).toBe("2");
  });

  function seedReview(suffix: number, variants = false) {
    const reviewId = "ef434510-0d9e-4fd0-bf3c-bdf6b76a000" + suffix;
    const name = "Vault Classic " + suffix;
    const mid = "checkout-in-" + suffix;
    const productId = 100 + suffix;
    const chat = 200 + suffix;
    const colors = variants
      ? '[{"color":"Blue","availability":"IN_STOCK","price":125000,"sizes":[{"size":"OS","stock":3}]}]'
      : "[]";
    query(`
      insert into products(id,name,category,price,stock,availability,variants) overriding system value
        values (${productId},'${name}','WATCHES','100000',3,'IN_STOCK','${colors}'::jsonb);
      insert into ig_conversations(id, ig_user_id) overriding system value values (${chat},'test-${suffix}');
      insert into ig_messages(conversation_id,direction,sender,intent,body,send_status)
        values (${chat},'out','bot','order_review','${name} — «Батлах 5421»','sent');
      update ig_conversations set draft=jsonb_build_object(
        'id','${reviewId}','productId',${productId},'watchLabel','${name}','watchPrice',${variants ? 125000 : 100000},
        'quantity',2,'phone','99112233','address','БЗД 3-р байр','awaiting','confirm',
        ${variants ? "'color','Blue','size','OS'," : ""}
        'review',jsonb_build_object('issuedAt',floor(extract(epoch from now()) * 1000),'code','5421',
          'promptId',(select max(id) from ig_messages where conversation_id=${chat}))) where id=${chat};
      insert into ig_messages(conversation_id,direction,sender,meta_message_id,body)
        values (${chat},'in','customer','${mid}','Батлах 5421');
    `);
    const submit = `select public.confirm_vault13_instagram_order(${chat},'${reviewId}','${mid}')::text`;
    const balance = () => query(`select stock from products where id=${productId}`);
    return { submit, balance, productId, chat, mid };
  }

  it("creates one pending order for the sent review and clears its personal details atomically", () => {
    const { submit, balance, chat } = seedReview(1);
    const receipt = JSON.parse(query(submit));
    expect(receipt).toMatchObject({ duplicate: false, total: 200000 });
    expect(JSON.parse(query(submit))).toEqual({ ...receipt, duplicate: true });
    expect(balance()).toBe("1");
    expect(query(`select draft::text || '|' || last_order_id from ig_conversations where id=${chat}`)).toBe("{}|" + receipt.id);
    expect(query(`select payment_status || '|' || payment_method || '|' || (items->0->>'quantity')
      from orders where id=${receipt.id}`)).toBe("PENDING|INSTAGRAM|2");
    expect(query(`select count(*) from ig_order_keys where conversation_id=${chat}`)).toBe("1");
    expect(query("select has_function_privilege('anon','public.confirm_vault13_instagram_order(bigint,text,text)','execute')")).toBe("f");
  });

  it("blocks unconfirmed, unsent, stale, paused and changed checkouts without affecting stock", () => {
    const { submit, balance, productId, chat, mid } = seedReview(2);
    for (const [change, reason] of [
      [`update ig_messages set body='тийм' where meta_message_id='${mid}'`, "STALE_CONFIRMATION"],
      [`update ig_messages set body='Батлах 1000' where meta_message_id='${mid}'`, "STALE_CONFIRMATION"],
      [`update ig_messages set send_status='failed' where conversation_id=${chat} and sender='bot'`, "STALE_CONFIRMATION"],
      [`update ig_messages set created_at=now()-interval '25 hours' where conversation_id=${chat} and sender='bot'`, "STALE_CONFIRMATION"],
      [`insert into ig_messages(conversation_id,direction,sender,body) values (${chat},'in','customer','болих')`, "STALE_CONFIRMATION"],
      [`update ig_conversations set mode='human' where id=${chat}`, "CHAT_PAUSED"],
      ["update ig_bot_settings set paused=true", "CHAT_PAUSED"],
      [`update products set price='200000' where id=${productId}`, "TOTAL_MISMATCH"],
      [`update products set stock=0 where id=${productId}`, "ITEM_CHANGED"],
      [`update products set availability='PREORDER' where id=${productId}`, "ITEM_CHANGED"],
      [`update products set name='Other' where id=${productId}`, "ITEM_CHANGED"],
    ]) {
      expect(() => query("begin; " + change + "; " + submit + "; rollback;")).toThrow(reason);
    }
    expect(balance()).toBe("3");
    expect(query(`select count(*) from ig_order_keys where conversation_id=${chat}`)).toBe("0");
  });

  it("accepts the real edited review payload and records only the final address and count", () => {
    const { chat, productId, mid, balance } = seedReview(5);
    const catalog = toBotCatalog([JSON.parse(query(`select row_to_json(p) from products p where id=${productId}`))]);
    const context = { currentProductId: productId, confirmed: {}, assumptions: {} };
    const initial = prepareReview({ productId, phone: "99112233", address: "СБД 6-р байр" }, catalog, context)!;
    const edit = reviewControl({ draft: initial, catalog, context, text: "Хаяг БЗД 7-р байр" });
    if (edit?.kind !== "review") throw new Error("Expected an updated review");
    const count = reviewControl({ draft: edit.draft, catalog, context, text: "2 ширхэг" });
    if (count?.kind !== "review") throw new Error("Expected a quantity update");
    const promptId = Number(query(`select id from ig_messages where conversation_id=${chat} and sender='bot'`));
    const draft = { ...count.draft, review: { ...count.draft.review, promptId } };
    const text = "batlakh " + draft.review.code;
    expect(reviewControl({ draft, catalog, context, text })?.kind).toBe("submit");
    const sqlQuote = (value: string) => "'" + value.replaceAll("'", "''") + "'";
    query(`
      update ig_conversations set draft=${sqlQuote(JSON.stringify(draft))}::jsonb where id=${chat};
      update ig_messages set body=${sqlQuote(reviewText(draft))} where id=${promptId};
      update ig_messages set body=${sqlQuote(text)} where meta_message_id='${mid}';
      insert into ig_messages(conversation_id,direction,sender,body,intent,send_status)
        values (${chat},'out','bot','Захиалгын мэдээллийг шалгаж байна.','order_submit','stored');
    `);
    const call = `select public.confirm_vault13_instagram_order(${chat},'${draft.id}','${mid}')::text`;
    const receipt = JSON.parse(query(call));
    expect(receipt).toMatchObject({ total: 200000, duplicate: false });
    expect(query(`select customer_address || '|' || (items -> 0 ->> 'quantity') from orders where id=${receipt.id}`))
      .toBe("БЗД 7-р байр|2");
    expect(query(`select needs_followup from ig_conversations where id=${chat}`)).toBe("t");
    expect(balance()).toBe("1");
  });

  it("serializes simultaneous approvals with distinct message IDs and rejects unrelated retries", async () => {
    const { submit, chat, mid, balance } = seedReview(4);
    query(`insert into ig_messages(conversation_id,direction,sender,meta_message_id,body)
      values (${chat},'in','customer','second-mid','Батлах 5421')`);
    const results = await Promise.all([submit, submit.replace(mid, "second-mid")].map(async sql => {
      const result = await promisify(execFile)("psql", ["-d", database, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-c", sql],
        { env: psqlEnvironment(), cwd: root });
      return JSON.parse(result.stdout);
    }));
    expect(results.map(r => r.duplicate).sort()).toEqual([false, true]);
    expect(results[0].id).toBe(results[1].id);
    expect(balance()).toBe("1");
    query(`insert into ig_messages(conversation_id,direction,sender,meta_message_id,body)
      values (${chat},'in','customer','third-mid','болих')`);
    expect(() => query(submit.replace(mid, "third-mid"))).toThrow(/INVALID_CONFIRMATION/);
  });

  it("checks the selected variant in the transaction and prices it exactly once", () => {
    const { submit, balance, productId } = seedReview(3, true);
    expect(() => query(`begin; update products set variants=jsonb_set(variants, '{0,availability}','"PREORDER"') where id=${productId}; ${submit}; rollback;`)).toThrow(/ITEM_CHANGED/);
    const saved = JSON.parse(query(submit));
    expect(saved).toMatchObject({ total: 250000, duplicate: false });
    expect(JSON.parse(query(submit)).duplicate).toBe(true);
    expect(balance()).toBe("1");
    expect(query(`select variants #>> '{0,sizes,0,stock}' from products where id=${productId}`)).toBe("1");
  });
});
