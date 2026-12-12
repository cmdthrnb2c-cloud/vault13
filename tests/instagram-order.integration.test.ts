import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const database = "vault13_ig_bot_test";

function psql(databaseName: string, args: string[]) {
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

  return execFileSync("psql", ["-d", databaseName, "-v", "ON_ERROR_STOP=1", ...args], {
    encoding: "utf8",
    cwd: root,
    env,
  });
}

function query(sql: string) {
  return psql(database, ["-t", "-A", "-c", sql]).trim();
}

function apply(file: string) {
  psql(database, ["-f", path.join(root, file)]);
}

describe("Instagram orders on the existing shop schema", () => {
  it("reads seeded products, saves one order, and does not deduct stock twice", () => {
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
});
