"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

function validId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function field(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

async function getAuthorisedTeacher() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) return { error: "Please sign in again." as const };

  const admin = createAdminClient();

  const { data: teacher } = await admin
    .from("teachers")
    .select("id, school_id, status, must_change_password")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (!teacher || teacher.status !== "active" || teacher.must_change_password) {
    return { error: "Your teacher account is not authorised." as const };
  }

  const { data: school } = await admin
    .from("schools")
    .select("id")
    .eq("id", teacher.school_id)
    .eq("status", "approved")
    .maybeSingle();

  if (!school) return { error: "Your school is not approved." as const };

  const { data: membership } = await admin
    .from("school_memberships")
    .select("id")
    .eq("user_id", user.id)
    .eq("school_id", teacher.school_id)
    .eq("role", "teacher")
    .eq("status", "active")
    .maybeSingle();

  if (!membership) {
    return { error: "Your teaching access is not active." as const };
  }

  return { admin, teacher, user };
}

export async function gradeClassroomSubmission(formData: FormData) {
  const submissionId = field(formData, "submissionId");
  const roomId = field(formData, "roomId");
  const scoreText = field(formData, "score");
  const feedback = field(formData, "feedback");

  if (!validId(submissionId) || !validId(roomId)) {
    return { success: false, message: "Invalid submission or classroom." };
  }

  if (!scoreText || !Number.isFinite(Number(scoreText))) {
    return { success: false, message: "Enter a valid score." };
  }

  if (feedback.length > 5000) {
    return { success: false, message: "Feedback must not exceed 5,000 characters." };
  }

  const auth = await getAuthorisedTeacher();
  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const { admin, teacher, user } = auth;

  const { data: submission } = await admin
    .from("classroom_submissions")
    .select("id, assignment_id, status, score")
    .eq("id", submissionId)
    .eq("school_id", teacher.school_id)
    .maybeSingle();

  if (!submission) {
    return { success: false, message: "Submission not found." };
  }

  const { data: assignment } = await admin
    .from("classroom_assignments")
    .select("id, room_id, teacher_id, max_score")
    .eq("id", submission.assignment_id)
    .eq("school_id", teacher.school_id)
    .eq("teacher_id", teacher.id)
    .eq("room_id", roomId)
    .maybeSingle();

  if (!assignment) {
    return { success: false, message: "You cannot grade this submission." };
  }

  if (!["submitted", "returned"].includes(submission.status)) {
    return {
      success: false,
      message: "This submission has already been graded or cannot be graded.",
    };
  }

  const score = Number(scoreText);
  const maximum = Number(assignment.max_score);

  if (
    !Number.isFinite(maximum) ||
    score < 0 ||
    score > maximum
  ) {
    return {
      success: false,
      message: `The score must be between 0 and ${assignment.max_score}.`,
    };
  }

  const { data: updated, error } = await admin
    .from("classroom_submissions")
    .update({
      score,
      feedback: feedback || null,
      marked_by: user.id,
      marked_at: new Date().toISOString(),
      status: "marked",
    })
    .eq("id", submission.id)
    .eq("school_id", teacher.school_id)
    .in("status", ["submitted", "returned"])
    .select("id")
    .maybeSingle();

  if (error || !updated) {
    return { success: false, message: "Could not save the grade. Please try again." };
  }

  revalidatePath(`/teacher-portal/classrooms/${roomId}`);
  revalidatePath(`/student/classrooms/${roomId}`);

  return { success: true, message: "Assignment graded successfully." };
}

export async function returnClassroomSubmission(formData: FormData) {
  const submissionId = field(formData, "submissionId");
  const roomId = field(formData, "roomId");
  const feedback = field(formData, "feedback");

  if (!validId(submissionId) || !validId(roomId)) {
    return { success: false, message: "Invalid submission or classroom." };
  }

  if (feedback.length < 3 || feedback.length > 5000) {
    return {
      success: false,
      message: "Give the student feedback explaining what needs correction.",
    };
  }

  const auth = await getAuthorisedTeacher();
  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const { admin, teacher } = auth;

  const { data: submission } = await admin
    .from("classroom_submissions")
    .select("id, assignment_id, status")
    .eq("id", submissionId)
    .eq("school_id", teacher.school_id)
    .maybeSingle();

  if (!submission) {
    return { success: false, message: "Submission not found." };
  }

  const { data: assignment } = await admin
    .from("classroom_assignments")
    .select("id")
    .eq("id", submission.assignment_id)
    .eq("school_id", teacher.school_id)
    .eq("teacher_id", teacher.id)
    .eq("room_id", roomId)
    .maybeSingle();

  if (!assignment) {
    return { success: false, message: "You cannot return this submission." };
  }

  if (!["submitted", "returned"].includes(submission.status)) {
    return {
      success: false,
      message: "Only ungraded submissions can be returned for correction.",
    };
  }

  const { data: updated, error } = await admin
    .from("classroom_submissions")
    .update({
      score: null,
      feedback,
      marked_by: null,
      marked_at: null,
      status: "returned",
    })
    .eq("id", submission.id)
    .eq("school_id", teacher.school_id)
    .in("status", ["submitted", "returned"])
    .select("id")
    .maybeSingle();

  if (error || !updated) {
    return { success: false, message: "Could not return the work. Please try again." };
  }

  revalidatePath(`/teacher-portal/classrooms/${roomId}`);
  revalidatePath(`/student/classrooms/${roomId}`);

  return { success: true, message: "Work returned to the student for correction." };
}