
"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getVerifiedTeacher() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return null;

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
  ) return null;

  const { data: school } = await admin
    .from("schools")
    .select("id")
    .eq("id", teacher.school_id)
    .eq("status", "approved")
    .maybeSingle();

  if (!school) return null;

  const { data: membership } = await admin
    .from("school_memberships")
    .select("id")
    .eq("user_id", user.id)
    .eq("school_id", teacher.school_id)
    .eq("role", "teacher")
    .eq("status", "active")
    .maybeSingle();

  if (!membership) return null;

  return { user, teacher, admin };
}

export async function createTeacherLiveTutorial(formData: FormData) {
  const classId = String(formData.get("classId") || "").trim();
  const title = String(formData.get("title") || "").trim();
  const subject = String(formData.get("subject") || "").trim();
  const topic = String(formData.get("topic") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const startValue = String(formData.get("scheduledStart") || "").trim();
  const endValue = String(formData.get("scheduledEnd") || "").trim();

  if (!UUID.test(classId)) {
    return { success: false, message: "Select a valid assigned class." };
  }

  if (
    title.length < 3 || title.length > 120 ||
    subject.length < 2 || subject.length > 80 ||
    topic.length < 2 || topic.length > 120
  ) {
    return {
      success: false,
      message: "Enter a valid title, subject and topic.",
    };
  }

  if (description.length > 1500) {
    return { success: false, message: "Description is too long." };
  }

  // datetime-local has no timezone. Interpret it as Nigeria time (UTC+1).
  const start = new Date(`${startValue}:00+01:00`);
  const end = new Date(`${endValue}:00+01:00`);

  if (
    !Number.isFinite(start.getTime()) ||
    !Number.isFinite(end.getTime()) ||
    end <= start
  ) {
    return { success: false, message: "Enter a valid session schedule." };
  }

  if (end.getTime() - start.getTime() > 4 * 60 * 60 * 1000) {
    return {
      success: false,
      message: "A session cannot exceed four hours.",
    };
  }

  const verified = await getVerifiedTeacher();

  if (!verified) {
    return { success: false, message: "Your teacher access could not be verified." };
  }

  const { user, teacher, admin } = verified;

  const { data: assignment } = await admin
    .from("teacher_class_assignments")
    .select("class_id")
    .eq("school_id", teacher.school_id)
    .eq("teacher_id", teacher.id)
    .eq("class_id", classId)
    .maybeSingle();

  if (!assignment) {
    return {
      success: false,
      message: "You can only create tutorials for classes assigned to you.",
    };
  }

  const { data: schoolClass } = await admin
    .from("school_classes")
    .select("id")
    .eq("id", classId)
    .eq("school_id", teacher.school_id)
    .is("archived_at", null)
    .is("deleted_at", null)
    .maybeSingle();

  if (!schoolClass) {
    return { success: false, message: "That class is unavailable." };
  }

  const id = randomUUID();

  const { error } = await admin
    .from("teacher_live_tutorials")
    .insert({
      id,
      school_id: teacher.school_id,
      teacher_id: teacher.id,
      class_id: classId,
      title,
      subject,
      topic,
      description: description || null,
      scheduled_start: start.toISOString(),
      scheduled_end: end.toISOString(),
      status: "scheduled",
      livekit_room_name: `mican-school-live-${id}`,
      created_by: user.id,
    });

  if (error) {
    console.error("Teacher live tutorial creation:", error.message);
    return {
      success: false,
      message: "Unable to create the tutorial. Please try again.",
    };
  }

  revalidatePath("/teacher-portal");
  revalidatePath("/student/dashboard");

  return { success: true, message: "Live tutorial scheduled successfully." };
}

export async function updateTeacherLiveTutorialStatus(formData: FormData) {
  const tutorialId = String(formData.get("tutorialId") || "").trim();
  const nextStatus = String(formData.get("status") || "").trim();

  if (
    !UUID.test(tutorialId) ||
    !["live", "ended", "cancelled"].includes(nextStatus)
  ) {
    return { success: false, message: "Invalid tutorial update." };
  }

  const verified = await getVerifiedTeacher();

  if (!verified) {
    return { success: false, message: "Your teacher access could not be verified." };
  }

  const { teacher, admin } = verified;

  const { data: tutorial } = await admin
    .from("teacher_live_tutorials")
    .select("id, status")
    .eq("id", tutorialId)
    .eq("teacher_id", teacher.id)
    .eq("school_id", teacher.school_id)
    .maybeSingle();

  if (!tutorial) {
    return { success: false, message: "Tutorial not found in your account." };
  }

  if (["ended", "cancelled"].includes(tutorial.status)) {
    return { success: false, message: "This tutorial is already closed." };
  }

  if (
    nextStatus === "ended" && tutorial.status !== "live"
  ) {
    return { success: false, message: "Only a live tutorial can be ended." };
  }

  if (
    nextStatus === "live" && tutorial.status !== "scheduled"
  ) {
    return { success: false, message: "This tutorial cannot be started." };
  }

  const { error } = await admin
    .from("teacher_live_tutorials")
    .update({
      status: nextStatus,
      updated_at: new Date().toISOString(),
    })
    .eq("id", tutorialId)
    .eq("teacher_id", teacher.id)
    .eq("school_id", teacher.school_id);

  if (error) {
    return { success: false, message: "Unable to update tutorial status." };
  }

  revalidatePath("/teacher-portal");
  revalidatePath("/student/dashboard");

  return {
    success: true,
    message:
      nextStatus === "live"
        ? "Your tutorial is now live."
        : "Tutorial session updated.",
  };
}
