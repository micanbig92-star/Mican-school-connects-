
import { NextRequest, NextResponse } from "next/server";
import { WebhookReceiver } from "livekit-server-sdk";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROOM_PREFIX = "mican-live-";
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function response(ok: boolean, status = 200) {
  return NextResponse.json(
    { ok },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;

  if (!apiKey || !apiSecret) {
    console.error("LiveKit webhook credentials are missing.");
    return response(false, 503);
  }

  const authorization = request.headers.get("authorization");

  if (!authorization) {
    return response(false, 401);
  }

  let event;

  try {
    // Keep the original request body for LiveKit signature verification.
    const rawBody = await request.text();

    if (!rawBody) {
      return response(false, 400);
    }

    const receiver = new WebhookReceiver(apiKey, apiSecret);
    event = await receiver.receive(rawBody, authorization);
  } catch {
    console.error("LiveKit webhook signature verification failed.");
    return response(false, 401);
  }

  // Only student connection events are relevant here.
  if (
    event.event !== "participant_joined" &&
    event.event !== "participant_left"
  ) {
    return response(true);
  }

  const roomName = event.room?.name;
  const participant = event.participant;

  if (!roomName || !participant?.identity || !participant.sid) {
    return response(false, 400);
  }

  if (!roomName.startsWith(ROOM_PREFIX)) {
    return response(true);
  }

  const tutorialId = roomName.slice(ROOM_PREFIX.length);

  if (!UUID.test(tutorialId)) {
    return response(false, 400);
  }

  const occurredAtSeconds = Number(event.createdAt);
  const occurredAt = new Date(
    Number.isFinite(occurredAtSeconds) && occurredAtSeconds > 0
      ? occurredAtSeconds * 1000
      : Date.now()
  ).toISOString();

  try {
    const admin = createAdminClient();

    // A participant leaving closes only their matching connection session.
    if (event.event === "participant_left") {
      const { error } = await admin
        .from("live_tutorial_attendance")
        .update({ left_at: occurredAt })
        .eq("tutorial_id", tutorialId)
        .eq("participant_sid", participant.sid)
        .is("left_at", null);

      if (error) {
        console.error("Could not record tutorial departure:", error.message);
        return response(false, 500);
      }

      return response(true);
    }

    // Resolve the LiveKit identity to a real student account.
    // Teacher accounts and other participants are intentionally ignored.
    const { data: student, error: studentError } = await admin
      .from("students")
      .select("id, school_id, status, archived_at, deleted_at")
      .eq("auth_user_id", participant.identity)
      .maybeSingle();

    if (studentError) {
      console.error("Student lookup failed:", studentError.message);
      return response(false, 500);
    }

    if (
      !student ||
      student.status !== "active" ||
      student.archived_at ||
      student.deleted_at
    ) {
      return response(true);
    }

    // Confirm the student's school is approved.
    const { data: school, error: schoolError } = await admin
      .from("schools")
      .select("id, status")
      .eq("id", student.school_id)
      .maybeSingle();

    if (schoolError) {
      console.error("School verification failed:", schoolError.message);
      return response(false, 500);
    }

    if (!school || school.status !== "approved") {
      return response(true);
    }

    // Confirm this school has joined this specific tutorial.
    const { data: enrolment, error: enrolmentError } = await admin
      .from("live_tutorial_school_enrolments")
      .select("id, status")
      .eq("school_id", student.school_id)
      .eq("tutorial_id", tutorialId)
      .maybeSingle();

    if (enrolmentError) {
      console.error("Tutorial enrolment lookup failed:", enrolmentError.message);
      return response(false, 500);
    }

    if (!enrolment || enrolment.status !== "participating") {
      return response(true);
    }

    // Confirm that the tutorial still exists and is published.
    const { data: tutorial, error: tutorialError } = await admin
      .from("live_tutorials")
      .select("id, status")
      .eq("id", tutorialId)
      .maybeSingle();

    if (tutorialError) {
      console.error("Tutorial lookup failed:", tutorialError.message);
      return response(false, 500);
    }

    if (!tutorial || tutorial.status !== "published") {
      return response(true);
    }

    // One row per actual LiveKit participant connection.
    // Duplicate webhook deliveries cannot create duplicate sessions.
    const { error: insertError } = await admin
      .from("live_tutorial_attendance")
      .upsert(
        {
          school_id: student.school_id,
          tutorial_id: tutorialId,
          student_id: student.id,
          participant_identity: participant.identity,
          participant_sid: participant.sid,
          joined_at: occurredAt,
          left_at: null,
        },
        {
          onConflict: "tutorial_id,participant_sid",
          ignoreDuplicates: true,
        }
      );

    if (insertError) {
      console.error("Could not record tutorial attendance:", insertError.message);
      return response(false, 500);
    }

    return response(true);
  } catch (error) {
    console.error(
      "Live tutorial attendance webhook failed:",
      error instanceof Error ? error.message : "Unknown error"
    );

    return response(false, 500);
  }
}
