import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const schoolTypes = [
  "Primary", "Secondary", "Combined",
  "Technical / Vocational", "College",
  "University", "Other",
];

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

function reply(message: string, status: number) {
  return NextResponse.json(
    { ok: status < 400, message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

function validOptionalEmail(value: string) {
  return !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validWebsite(value: string) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return reply("Invalid registration request.", 403);
  }

  if (!request.headers.get("content-type")?.includes("application/json")) {
    return reply("Invalid request format.", 415);
  }

  let body: Record<string, unknown>;

  try {
    body = await request.json();
  } catch {
    return reply("Invalid registration details.", 400);
  }

  const username = clean(body.username, 32).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  const adminName = clean(body.adminName, 150);

  const schoolName = clean(body.schoolName, 150);
  const schoolType = clean(body.schoolType, 60);
  const country = clean(body.country, 100);
  const state = clean(body.state, 100);
  const city = clean(body.city, 100);
  const address = clean(body.address, 250);
  const schoolEmail = clean(body.schoolEmail, 254).toLowerCase();
  const schoolPhone = clean(body.schoolPhone, 30);
  const website = clean(body.website, 250);
  const registrationNumber = clean(body.registrationNumber, 100);
  const adminEmail = clean(body.adminEmail, 254).toLowerCase();

  if (
    username.length < 3 ||
    !/^[a-z0-9._-]+$/.test(username)
  ) {
    return reply("Username must contain 3–32 letters, numbers, dots, underscores or hyphens.", 400);
  }

  if (password.length < 10 || password.length > 72) {
    return reply("Password must contain 10–72 characters.", 400);
  }

  if (
    adminName.length < 2 ||
    !schoolName ||
    !schoolTypes.includes(schoolType) ||
    !country || !state || !city || !address || !schoolPhone
  ) {
    return reply("Please complete all required school and administrator details.", 400);
  }

  if (
    !validOptionalEmail(schoolEmail) ||
    !validOptionalEmail(adminEmail) ||
    !validWebsite(website)
  ) {
    return reply("Please enter a valid email address or website.", 400);
  }

  const admin = createAdminClient();

  const { data: existing, error: lookupError } = await admin
    .from("account_usernames")
    .select("user_id")
    .ilike("username", username)
    .maybeSingle();

  if (lookupError) {
    return reply("Could not check username availability.", 500);
  }

  if (existing) {
    return reply("That username is already taken. Please choose another.", 409);
  }

  // Supabase Auth needs an email internally. This private reserved address
  // is not used for contact or verification.
  const authEmail = `${username}@mican.invalid`;

  const { data: authData, error: authError } =
    await admin.auth.admin.createUser({
      email: authEmail,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: adminName,
        username,
        optional_contact_email: adminEmail || null,
        account_type: "school_owner",
      },
    });

  if (authError || !authData.user) {
    return reply("Could not create this account. The username may already be registered.", 400);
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
    return reply("Could not save the username. Please try again.", 500);
  }

  const { error: profileError } = await admin
    .from("profiles")
    .upsert({ id: userId, full_name: adminName });

  if (profileError) {
    await rollback();
    return reply("Could not save administrator details.", 500);
  }

  const { data: school, error: schoolError } = await admin
    .from("schools")
    .insert({
      school_name: schoolName,
      school_type: schoolType,
      country,
      state,
      city,
      address,
      contact_email: schoolEmail || null,
      contact_phone: schoolPhone,
      website_url: website || null,
      registration_number: registrationNumber || null,
      created_by: userId,
      status: "pending_review",
    })
    .select("id")
    .single();

  if (schoolError || !school) {
    await rollback();
    return reply("Could not save the school application. Please try again.", 500);
  }

  const { error: membershipError } = await admin
    .from("school_memberships")
    .insert({
      school_id: school.id,
      user_id: userId,
      role: "owner",
      status: "pending",
    });

  if (membershipError) {
    await admin.from("schools").delete().eq("id", school.id);
    await rollback();
    return reply("Could not complete school registration.", 500);
  }

  return NextResponse.json(
    {
      ok: true,
      message: "School application submitted. You can now sign in with your username and password. Your school is waiting for review.",
    },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
}