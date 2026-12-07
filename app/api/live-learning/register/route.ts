import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

function response(message: string, status: number) {
  return NextResponse.json(
    { ok: status < 400, message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return response("Invalid request origin.", 403);
  }

  if (!request.headers.get("content-type")?.includes("application/json")) {
    return response("Invalid request format.", 415);
  }

  let body: Record<string, unknown>;

  try {
    body = await request.json();
  } catch {
    return response("Invalid registration details.", 400);
  }

  const fullName = clean(body.fullName, 160);
  const username = clean(body.username, 32).toLowerCase();
  const email = clean(body.email, 254).toLowerCase();
  const phone = clean(body.phone, 40);
  const subject = clean(body.subjectSpecialisation, 160);
  const password = typeof body.password === "string" ? body.password : "";

  if (fullName.length < 2) {
    return response("Enter your full name.", 400);
  }

  if (
    username.length < 3 ||
    !/^[a-z0-9._-]+$/.test(username)
  ) {
    return response("Choose a valid username using 3–32 letters, numbers, dots, underscores or hyphens.", 400);
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return response("Enter a valid contact email or leave it empty.", 400);
  }

  if (phone.length < 7) {
    return response("Enter a valid phone number.", 400);
  }

  if (!subject) {
    return response("Enter your subject specialisation.", 400);
  }

  if (password.length < 10 || password.length > 72) {
    return response("Password must contain 10–72 characters.", 400);
  }

  const admin = createAdminClient();

  const { data: existing, error: lookupError } = await admin
    .from("account_usernames")
    .select("user_id")
    .eq("username", username)
    .maybeSingle();

  if (lookupError) {
    return response("Could not check username availability.", 500);
  }

  if (existing) {
    return response("That username is already taken.", 409);
  }

  const authEmail = `${username}@mican.invalid`;

  const { data: authData, error: authError } =
    await admin.auth.admin.createUser({
      email: authEmail,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        username,
        optional_contact_email: email || null,
        account_type: "live_teacher",
      },
    });

  if (authError || !authData.user) {
    return response("Could not create your account. Please try another username.", 400);
  }

  const userId = authData.user.id;

  const rollback = async () => {
    await admin.auth.admin.deleteUser(userId);
  };

  const { error: usernameError } = await admin
    .from("account_usernames")
    .insert({ user_id: userId, username });

  if (usernameError) {
    await rollback();
    return response("Could not save your username. Please try again.", 500);
  }

  const { error: profileError } = await admin
    .from("profiles")
    .upsert({ id: userId, full_name: fullName });

  if (profileError) {
    await rollback();
    return response("Could not save your profile.", 500);
  }

  const { error: insertError } = await admin
    .from("platform_live_teachers")
    .insert({
      user_id: userId,
      full_name: fullName,
      email: email || null,
      phone,
      subject_specialisation: subject,
      status: "pending",
    });

  if (insertError) {
    await rollback();
    return response("Could not complete your teacher application. Please try again.", 500);
  }

  return NextResponse.json(
    {
      ok: true,
      message: "Your teacher account has been created. Your application is waiting for MICAN Super Admin approval.",
    },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
}