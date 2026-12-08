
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

  // Existing administrators may use their email address as their username.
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

  // Check whether this account belongs to a school teacher.
  // The database relationship, not account metadata, determines the role.
  const { data: teacher, error: teacherError } = await admin
    .from("teachers")
    .select("id, school_id, must_change_password, status")
    .eq("auth_user_id", signedIn.user.id)
    .maybeSingle();

  if (teacherError) {
    return failure("Sign-in is temporarily unavailable.", 500);
  }

  if (teacher) {
    if (teacher.status !== "active") {
      return failure("This teacher account is not active. Contact your school administrator.", 403);
    }

    const { data: school, error: schoolError } = await admin
      .from("schools")
      .select("id, status")
      .eq("id", teacher.school_id)
      .maybeSingle();

    if (schoolError) {
      return failure("Sign-in is temporarily unavailable.", 500);
    }

    if (!school || school.status !== "approved") {
      return failure("This school's account is not currently approved.", 403);
    }

    const { data: membership, error: membershipError } = await admin
      .from("school_memberships")
      .select("id")
      .eq("user_id", signedIn.user.id)
      .eq("school_id", teacher.school_id)
      .eq("role", "teacher")
      .eq("status", "active")
      .maybeSingle();

    if (membershipError) {
      return failure("Sign-in is temporarily unavailable.", 500);
    }

    if (!membership) {
      return failure("Your teacher access is not active. Contact your school administrator.", 403);
    }

    response.headers.set(
      "Cache-Control",
      "no-store, max-age=0"
    );

    const redirectTo = teacher.must_change_password
      ? "/teacher/change-password"
      : "/teacher-portal";

    response.headers.set("X-Account-Type", "school-teacher");

    return NextResponse.json(
      { ok: true, redirectTo },
      {
        status: 200,
        headers: response.headers,
      }
    );
  }

  // Preserve the existing sign-in behaviour for administrators
  // and other school accounts.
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
