import "server-only";

import { createClient } from "@supabase/supabase-js";
import { hasAdminSession } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase-server";

function bearerToken(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
}

async function hasSupabaseAdmin(request: Request) {
  const token = bearerToken(request);
  if (!token) return false;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) return false;

  const supabase = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return false;

  try {
    const admin = createSupabaseAdminClient();
    const { data: row, error: rowError } = await admin
      .from("admin_users")
      .select("user_id")
      .eq("user_id", data.user.id)
      .maybeSingle();
    return !rowError && Boolean(row);
  } catch {
    return false;
  }
}

export async function requireAdmin(request: Request) {
  if (hasAdminSession(request)) return true;
  return hasSupabaseAdmin(request);
}
