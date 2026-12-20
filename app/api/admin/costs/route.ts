import { hasAdminSession } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase-server";

export async function PUT(request: Request) {
  if (!hasAdminSession(request)) return new Response(null, { status: 401 });
  const body = await request.json().catch(() => null);
  if (
    !Number.isSafeInteger(body?.product_id) ||
    body.product_id < 1 ||
    !Number.isSafeInteger(body.unit_cost) ||
    body.unit_cost < 0
  )
    return new Response(null, { status: 400 });
  const { error } = await createSupabaseAdminClient()
    .from("product_costs")
    .upsert({ product_id: body.product_id, unit_cost: body.unit_cost });
  return new Response(null, { status: error ? 500 : 204 });
}
