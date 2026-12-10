
import { NextRequest, NextResponse } from "next/server";
import { AccessToken } from "livekit-server-sdk";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return fail("Request origin could not be verified.", 403);
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return fail("Invalid request body.", 400);
  }

  const tutorialId =
    body && typeof body === "object" && "tutorialId" in body
      ? (body as { tutorialId?: unknown }).tutorialId
      : null;

  if (typeof tutorialId !== "string" || !UUID.test(tutorialId)) {
    return fail("A valid tutorial ID is required.", 400);
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return fail("Please sign in.", 401);

  const url = process.env.LIVEKIT_URL;
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;

  if (!url || !apiKey || !apiSecret) {
    return fail("Live classroom service is not configured.", 503);
  }

  const admin = createAdminClient();

  const { data: teacher } = await admin
    .from("teachers")
    .select("id, school_id, full_name, status, must_change_password")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (
    !teacher ||
    teacher.status !== "active" ||
    teacher.must_change_password
  ) {
    return fail("Active school teacher access is required.", 403);
  }

  const { data: membership } = await admin
    .from("school_memberships")
    .select("id")
    .eq("user_id", user.id)
    .eq("school_id", teacher.school_id)
    .eq("role", "teacher")
    .eq("status", "active")
    .maybeSingle();

  if (!membership) return fail("Teacher access is not active.", 403);

  const { data: tutorial } = await admin
    .from("teacher_live_tutorials")
    .select(
      "id, title, status, scheduled_start, scheduled_end, livekit_room_name, class_id"
    )
    .eq("id", tutorialId)
    .eq("teacher_id", teacher.id)
    .eq("school_id", teacher.school_id)
    .maybeSingle();

  if (!tutorial || tutorial.status !== "live") {
    return fail("This tutorial is not currently live.", 404);
  }

  const { data: assignment } = await admin
    .from("teacher_class_assignments")
    .select("id")
    .eq("teacher_id", teacher.id)
    .eq("school_id", teacher.school_id)
    .eq("class_id", tutorial.class_id)
    .maybeSingle();

  if (!assignment) {
    return fail("You are no longer assigned to this class.", 403);
  }

  const now = Date.now();
  const start = new Date(tutorial.scheduled_start).getTime();
  const end = new Date(tutorial.scheduled_end).getTime();

  // Allow the teacher to join after the planned end time.
  // Keep the 15-minute early-entry limit and date validation.
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    now < start - 15 * 60 * 1000
  ) {
    return fail("This tutorial is outside its scheduled time.", 403);
  }

  const token = new AccessToken(apiKey, apiSecret, {
    identity: user.id,
    name: teacher.full_name,
    ttl: "2h",
  });

  token.addGrant({
    roomJoin: true,
    room: tutorial.livekit_room_name,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  return NextResponse.json(
    {
      token: await token.toJwt(),
      serverUrl: url,
      roomName: tutorial.livekit_room_name,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
