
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

  if (!user) return fail("Please sign in as a student.", 401);

  const url = process.env.LIVEKIT_URL;
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;

  if (!url || !apiKey || !apiSecret) {
    return fail("Live classroom service is not configured.", 503);
  }

  const admin = createAdminClient();

  const { data: student } = await admin
    .from("students")
    .select("id, school_id, class_id, full_name, status, must_change_password")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (!student || student.status !== "active") {
    return fail("An active student account is required.", 403);
  }

  if (student.must_change_password) {
    return fail("Change your temporary password before joining.", 403);
  }

  if (!student.class_id) {
    return fail("You have not been assigned to a class.", 403);
  }

  const { data: school } = await admin
    .from("schools")
    .select("id")
    .eq("id", student.school_id)
    .eq("status", "approved")
    .maybeSingle();

  if (!school) return fail("Your school is not approved.", 403);

  const { data: tutorial } = await admin
    .from("teacher_live_tutorials")
    .select(
      "id, title, subject, topic, school_id, class_id, status, scheduled_start, scheduled_end, livekit_room_name"
    )
    .eq("id", tutorialId)
    .eq("school_id", student.school_id)
    .eq("class_id", student.class_id)
    .maybeSingle();

  if (!tutorial || tutorial.status !== "live") {
    return fail("This live tutorial is not available to your class.", 404);
  }

  const now = Date.now();
  const start = new Date(tutorial.scheduled_start).getTime();
  const end = new Date(tutorial.scheduled_end).getTime();

  // Students may continue joining after the planned end time
  // while the teacher keeps the tutorial status set to live.
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    now < start - 15 * 60 * 1000
  ) {
    return fail("This tutorial is outside its scheduled time.", 403);
  }

  const token = new AccessToken(apiKey, apiSecret, {
    identity: user.id,
    name: student.full_name,
    ttl: "2h",
  });

  // Students can watch and listen. They cannot publish camera or
  // microphone tracks through this initial student token.
  token.addGrant({
    roomJoin: true,
    room: tutorial.livekit_room_name,
    canPublish: false,
    canSubscribe: true,
    canPublishData: false,
  });

  return NextResponse.json(
    {
      token: await token.toJwt(),
      serverUrl: url,
      roomName: tutorial.livekit_room_name,
      tutorial: {
        id: tutorial.id,
        title: tutorial.title,
        subject: tutorial.subject,
        topic: tutorial.topic,
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
