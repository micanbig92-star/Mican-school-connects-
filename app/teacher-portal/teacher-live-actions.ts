
"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

function getField(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function isValidId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

async function getVerifiedTeacher() {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      error: "Please sign in again.",
      teacher: null,
      user: null,
      admin: null,
    };
  }

  const admin = createAdminClient();

  const { data: teacher, error: teacherError } = await admin
    .from("teachers")
    .select("id, school_id, full_name, status, must_change_password")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (
    teacherError ||
    !teacher ||
    teacher.status !== "active" ||
    teacher.must_change_password
  ) {
    return {
      error: "Your teacher account is not authorised.",
      teacher: null,
      user: null,
      admin: null,
    };
  }

  const { data: school, error: schoolError } = await admin
    .from("schools")
    .select("id")
    .eq("id", teacher.school_id)
    .eq("status", "approved")
    .maybeSingle();

  if (schoolError || !school) {
    return {
      error: "Your school is not currently approved.",
      teacher: null,
      user: null,
      admin: null,
    };
  }

  const { data: membership, error: membershipError } = await admin
    .from("school_memberships")
    .select("id")
    .eq("user_id", user.id)
    .eq("school_id", teacher.school_id)
    .eq("role", "teacher")
    .eq("status", "active")
    .maybeSingle();

  if (membershipError || !membership) {
    return {
      error: "Your school teaching access is not active.",
      teacher: null,
      user: null,
      admin: null,
    };
  }

  return {
    error: null,
    teacher,
    user,
    admin,
  };
}

export async function createTeacherLiveTutorial(formData: FormData) {
  const classId = getField(formData, "classId");
  const title = getField(formData, "title");
  const subject = getField(formData, "subject");
  const topic = getField(formData, "topic");
  const description = getField(formData, "description");
  const scheduledStartValue = getField(formData, "scheduledStart");
  const scheduledEndValue = getField(formData, "scheduledEnd");

  if (!isValidId(classId)) {
    return {
      success: false,
      message: "Please select a valid assigned class.",
    };
  }

  if (title.length < 3 || title.length > 150) {
    return {
      success: false,
      message: "Tutorial title must be between 3 and 150 characters.",
    };
  }

  if (!subject || subject.length > 100) {
    return {
      success: false,
      message: "Please enter a valid subject.",
    };
  }

  if (!topic || topic.length > 150) {
    return {
      success: false,
      message: "Please enter a valid topic.",
    };
  }

  if (description.length > 2000) {
    return {
      success: false,
      message: "Description must not exceed 2,000 characters.",
    };
  }

  if (!scheduledStartValue || !scheduledEndValue) {
    return {
      success: false,
      message: "Please select the tutorial start and end times.",
    };
  }

  // Interpret datetime-local values as Nigeria time (UTC+1).
  let scheduledStart = new Date(
    `${scheduledStartValue}:00+01:00`
  );

  const scheduledEnd = new Date(
    `${scheduledEndValue}:00+01:00`
  );

  if (
    Number.isNaN(scheduledStart.getTime()) ||
    Number.isNaN(scheduledEnd.getTime())
  ) {
    return {
      success: false,
      message: "Please enter valid tutorial dates and times.",
    };
  }

  const now = new Date();

  // If the selected start time is now or in the past,
  // create the tutorial as a live lesson starting immediately.
  const startImmediately =
    scheduledStart.getTime() <= now.getTime();

  if (startImmediately) {
    scheduledStart = now;
  }

  if (scheduledEnd.getTime() <= scheduledStart.getTime()) {
    return {
      success: false,
      message:
        "The planned end time must be later than the actual start time.",
    };
  }

  // No maximum tutorial duration is enforced.

  const verification = await getVerifiedTeacher();

  if (
    verification.error ||
    !verification.teacher ||
    !verification.user ||
    !verification.admin
  ) {
    return {
      success: false,
      message: verification.error || "Teacher verification failed.",
    };
  }

  const { teacher, user, admin } = verification;

  // Confirm the class is assigned to this teacher.
  const { data: assignment, error: assignmentError } = await admin
    .from("teacher_class_assignments")
    .select("class_id")
    .eq("school_id", teacher.school_id)
    .eq("teacher_id", teacher.id)
    .eq("class_id", classId)
    .maybeSingle();

  if (assignmentError || !assignment) {
    return {
      success: false,
      message: "You can only create tutorials for your assigned classes.",
    };
  }

  // Confirm the class belongs to the same school and is available.
  const { data: schoolClass, error: classError } = await admin
    .from("school_classes")
    .select("id")
    .eq("id", classId)
    .eq("school_id", teacher.school_id)
    .is("archived_at", null)
    .is("deleted_at", null)
    .maybeSingle();

  if (classError || !schoolClass) {
    return {
      success: false,
      message: "The selected class is unavailable.",
    };
  }

  const tutorialId = randomUUID();

  const initialStatus = startImmediately ? "live" : "scheduled";

  const { error: insertError } = await admin
    .from("teacher_live_tutorials")
    .insert({
      id: tutorialId,
      school_id: teacher.school_id,
      teacher_id: teacher.id,
      class_id: classId,
      title,
      subject,
      topic,
      description: description || null,
      scheduled_start: scheduledStart.toISOString(),
      scheduled_end: scheduledEnd.toISOString(),
      status: initialStatus,
      livekit_room_name: `mican-school-live-${tutorialId}`,
      created_by: user.id,
    });

  if (insertError) {
    console.error(
      "Teacher live tutorial creation failed:",
      insertError.message
    );

    return {
      success: false,
      message: "Unable to create the live tutorial. Please try again.",
    };
  }

  revalidatePath("/teacher-portal");
  revalidatePath("/student/dashboard");

  return {
    success: true,
    message: startImmediately
      ? "Your live tutorial has been created and is ready to enter."
      : "Your live tutorial has been scheduled successfully.",
  };
}

export async function updateTeacherLiveTutorialStatus(
  formData: FormData
) {
  const tutorialId = getField(formData, "tutorialId");
  const nextStatus = getField(formData, "status");

  if (!isValidId(tutorialId)) {
    return {
      success: false,
      message: "Invalid tutorial.",
    };
  }

  if (!["live", "ended", "cancelled"].includes(nextStatus)) {
    return {
      success: false,
      message: "Invalid tutorial status.",
    };
  }

  const verification = await getVerifiedTeacher();

  if (
    verification.error ||
    !verification.teacher ||
    !verification.admin
  ) {
    return {
      success: false,
      message: verification.error || "Teacher verification failed.",
    };
  }

  const { teacher, admin } = verification;

  const { data: tutorial, error: tutorialError } = await admin
    .from("teacher_live_tutorials")
    .select("id, status, scheduled_start, scheduled_end")
    .eq("id", tutorialId)
    .eq("school_id", teacher.school_id)
    .eq("teacher_id", teacher.id)
    .maybeSingle();

  if (tutorialError || !tutorial) {
    return {
      success: false,
      message: "Tutorial not found or you do not own it.",
    };
  }

  if (nextStatus === "live") {
    if (tutorial.status !== "scheduled") {
      return {
        success: false,
        message: "Only scheduled tutorials can be started.",
      };
    }

    // A teacher may start from 15 minutes before the scheduled start.
    // The planned end time does not prevent starting or continuing.
    const now = Date.now();

    const start = new Date(
      tutorial.scheduled_start
    ).getTime();

    const end = new Date(
      tutorial.scheduled_end
    ).getTime();

    if (!Number.isFinite(start) || !Number.isFinite(end)) {
      return {
        success: false,
        message: "The tutorial schedule is invalid.",
      };
    }

    if (now < start - 15 * 60 * 1000) {
      return {
        success: false,
        message:
          "You can start this tutorial only from 15 minutes before its scheduled start time.",
      };
    }
  }

  if (nextStatus === "ended" && tutorial.status !== "live") {
    return {
      success: false,
      message: "Only a live tutorial can be ended.",
    };
  }

  if (
    nextStatus === "cancelled" &&
    !["scheduled", "live"].includes(tutorial.status)
  ) {
    return {
      success: false,
      message: "This tutorial can no longer be cancelled.",
    };
  }

  const { error: updateError } = await admin
    .from("teacher_live_tutorials")
    .update({
      status: nextStatus,
      updated_at: new Date().toISOString(),
    })
    .eq("id", tutorialId)
    .eq("school_id", teacher.school_id)
    .eq("teacher_id", teacher.id);

  if (updateError) {
    console.error(
      "Teacher live tutorial status update failed:",
      updateError.message
    );

    return {
      success: false,
      message: "Unable to update the tutorial status.",
    };
  }

  revalidatePath("/teacher-portal");
  revalidatePath("/student/dashboard");

  return {
    success: true,
    message:
      nextStatus === "live"
        ? "Your tutorial is now live."
        : nextStatus === "ended"
          ? "Your tutorial has ended."
          : "Your tutorial has been cancelled.",
  };
}
