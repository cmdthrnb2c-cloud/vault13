import { NextResponse } from "next/server";
import {
  clearAdminSessionCookie,
  createAdminSessionCookie,
  hasAdminSession,
  isAdminAuthConfigured,
  isValidAdminPassword,
} from "@/lib/admin-auth";

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  if (!hasAdminSession(request)) {
    return NextResponse.json(
      { authenticated: false },
      { status: 401, headers: noStore }
    );
  }

  return NextResponse.json(
    { authenticated: true },
    { headers: noStore }
  );
}

export async function POST(request: Request) {
  if (!isAdminAuthConfigured()) {
    return NextResponse.json(
      { authenticated: false, error: "Админы нууц үг эсвэл session тохиргоо дутуу байна." },
      { status: 503, headers: noStore }
    );
  }

  let body: { password?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { authenticated: false, error: "Хүсэлтийн өгөгдөл буруу байна." },
      { status: 400, headers: noStore }
    );
  }

  if (!isValidAdminPassword(body.password)) {
    return NextResponse.json(
      { authenticated: false, error: "Нууц үг буруу байна." },
      { status: 401, headers: noStore }
    );
  }

  const response = NextResponse.json(
    { authenticated: true },
    { headers: noStore }
  );
  const cookie = createAdminSessionCookie();
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}

export async function DELETE() {
  const response = NextResponse.json(
    { authenticated: false },
    { headers: noStore }
  );
  const cookie = clearAdminSessionCookie();
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}
