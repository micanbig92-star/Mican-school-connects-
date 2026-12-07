
import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

function failure(message: string, status: number) {
  return NextResponse.json(
    { ok: false, message },
    {
      status,
      headers: { "Cache-Control": "no-store, max-age=0" },
    }
  );
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return failure("Invalid sign-in request.", 403);
  }

  if (!request.headers.get("content-type")?.includes("application/json")) {
    return failure("Invalid request format.", 415);
  }

  let body: Record<string, unknown>;

  try {
    body = await request.json();
  } catch {
    return failure("Enter your username and password.", 400);
  }

  const username =
    typeof body.username === "string" ? body.username.trim() : "";
  const password =
    typeof body.password === "string" ? body.password : "";

  if (
    username.length < 3 ||
    username.length > 254 ||
    password.length < 1 ||
    password.length > 72
  ) {
    return failure("Username or password is incorrect.", 401);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    return failure("Sign-in is temporarily unavailable.", 500);
  }

  let admin;

  try {
    admin = createAdminClient();
  } catch {
    return failure("Sign-in is temporarily unavailable.", 500);
  }

  let loginEmail = "";

  // Existing administrators may enter their current email as their username.
  if (username.includes("@")) {
    loginEmail = username.toLowerCase();
  } else {
    const { data, error } = await admin
      .from("account_usernames")
      .select("user_id")
      .ilike("username", username)
      .maybeSingle();

    if (error) {
      return failure("Sign-in is temporarily unavailable.", 500);
    }

    if (data?.user_id) {
      const { data: authData, error: authError } =
        await admin.auth.admin.getUserById(data.user_id);

      if (!authError) {
        loginEmail = authData.user?.email || "";
      }
    }
  }

  if (!loginEmail) {
    return failure("Username or password is incorrect.", 401);
  }

  const response = NextResponse.json(
    { ok: true, redirectTo: "/school-access" },
    {
      status: 200,
      headers: { "Cache-Control": "no-store, max-age=0" },
    }
  );

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const { data: signedIn, error: signInError } =
    await supabase.auth.signInWithPassword({
      email: loginEmail,
      password,
    });

  if (signInError || !signedIn.user) {
    return failure("Username or password is incorrect.", 401);
  }

  // Pending school applications can still sign in to check their status.
  const { data: membership, error: membershipError } = await admin
    .from("school_memberships")
    .select("id")
    .eq("user_id", signedIn.user.id)
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    return failure("Sign-in is temporarily unavailable.", 500);
  }

  if (!membership) {
    return failure("Username or password is incorrect.", 401);
  }

  return response;
}
