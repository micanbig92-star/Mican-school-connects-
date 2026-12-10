
import { NextRequest, NextResponse } from "next/server";
import { WebhookReceiver } from "livekit-server-sdk";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const authorization = request.headers.get("authorization");

  if (!apiKey || !apiSecret || !authorization) {
    return NextResponse.json({ error: "Webhook configuration missing." }, { status: 401 });
  }

  let event;

  try {
    const rawBody = await request.text();
    const receiver = new WebhookReceiver(apiKey, apiSecret);
    event = await receiver.receive(rawBody, authorization);
  } catch (error) {
    console.error("LiveKit webhook verification failed:", error);
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  try {
    const roomName = event.room?.name;
    const participant = event.participant;

    if (
      !roomName ||
      !participant?.identity ||
      !participant?.sid
    ) {
      return NextResponse.json({ received: true });
    }

    const admin = createAdminClient();

    const { data: tutorial, error: tutorialError } = await admin
      .from("teacher_live_tutorials")
      .select("id, school_id, class_id")
      .eq("livekit_room_name", roomName)
      .maybeSingle();

    // Ignore rooms belonging to the separate platform-managed system.
    if (tutorialError || !tutorial) {
      return NextResponse.json({ received: true });
    }

    const { data: student, error: studentError } = await admin
      .from("students")
      .select("id, school_id, class_id, status")
      .eq("auth_user_id", participant.identity)
      .maybeSingle();

    // Only record students who belong to this exact school and class.
    if (
      studentError ||
      !student ||
      student.status !== "active" ||
      student.school_id !== tutorial.school_id ||
      student.class_id !== tutorial.class_id
    ) {
      return NextResponse.json({ received: true });
    }

    if (event.event === "participant_joined") {
      const { error } = await admin
        .from("teacher_live_tutorial_attendance")
        .upsert(
          {
            tutorial_id: tutorial.id,
            school_id: tutorial.school_id,
            class_id: tutorial.class_id,
            student_id: student.id,
            participant_identity: participant.identity,
            participant_sid: participant.sid,
            joined_at: new Date().toISOString(),
            left_at: null,
          },
          { onConflict: "tutorial_id,participant_sid" }
        );

      if (error) {
        console.error("Attendance join record failed:", error.message);
        return NextResponse.json({ error: "Attendance could not be saved." }, { status: 500 });
      }
    }

    if (event.event === "participant_left") {
      const { error } = await admin
        .from("teacher_live_tutorial_attendance")
        .update({ left_at: new Date().toISOString() })
        .eq("tutorial_id", tutorial.id)
        .eq("participant_sid", participant.sid)
        .eq("student_id", student.id)
        .is("left_at", null);

      if (error) {
        console.error("Attendance leave record failed:", error.message);
        return NextResponse.json({ error: "Attendance could not be updated." }, { status: 500 });
      }
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Teacher live tutorial webhook error:", error);
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
