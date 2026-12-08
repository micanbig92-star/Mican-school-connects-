"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

function validId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

export async function submitClassroomAssignment(formData: FormData) {
  const assignmentId = String(formData.get("assignmentId") || "").trim();
  const roomId = String(formData.get("roomId") || "").trim();
  const answerText = String(formData.get("answerText") || "").trim();

  if (!validId(assignmentId) || !validId(roomId)) {
    return { success: false, message: "Invalid classroom or assignment." };
  }

  if (!answerText || answerText.length > 20000) {
    return {
      success: false,
      message: "Your answer must contain between 1 and 20,000 characters.",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, message: "Please sign in again." };
  }

  const admin = createAdminClient();

  const { data: student, error: studentError } = await admin
    .from("students")
    .select("id, school_id, status, must_change_password")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (
    studentError ||
    !student ||
    student.status !== "active" ||
    student.must_change_password
  ) {
    return {
      success: false,
      message: "Your student account is not authorised to submit work.",
    };
  }

  const { data: school } = await admin
    .from("schools")
    .select("id")
    .eq("id", student.school_id)
    .eq("status", "approved")
    .maybeSingle();

  if (!school) {
    return { success: false, message: "Your school is not approved." };
  }

  const { data: enrolment } = await admin
    .from("classroom_room_enrolments")
    .select("id")
    .eq("school_id", student.school_id)
    .eq("student_id", student.id)
    .eq("room_id", roomId)
    .eq("status", "active")
    .maybeSingle();

  if (!enrolment) {
    return {
      success: false,
      message: "You are not enrolled in this classroom.",
    };
  }

  const { data: assignment, error: assignmentError } = await admin
    .from("classroom_assignments")
    .select("id, room_id, due_at, status")
    .eq("id", assignmentId)
    .eq("room_id", roomId)
    .eq("school_id", student.school_id)
    .eq("status", "published")
    .maybeSingle();

  if (assignmentError || !assignment) {
    return {
      success: false,
      message: "This assignment is unavailable.",
    };
  }

  if (
    assignment.due_at &&
    new Date(assignment.due_at).getTime() < Date.now()
  ) {
    return {
      success: false,
      message: "The submission deadline has passed.",
    };
  }

  // Check the student's existing submission before allowing an update.
  const { data: existingSubmission, error: existingError } = await admin
    .from("classroom_submissions")
    .select("id, status, score")
    .eq("school_id", student.school_id)
    .eq("assignment_id", assignment.id)
    .eq("student_id", student.id)
    .maybeSingle();

  if (existingError) {
    return {
      success: false,
      message: "We could not check your previous submission. Please try again.",
    };
  }

  // A marked submission is locked so its grade cannot be erased by resubmitting.
  if (
    existingSubmission?.status === "marked" ||
    existingSubmission?.score !== null &&
      existingSubmission?.score !== undefined
  ) {
    return {
      success: false,
      message:
        "Your assignment has already been graded. Contact your teacher if you need to make a correction.",
    };
  }

  // New submissions and returned submissions can be submitted.
  // A returned submission may be corrected using the teacher's feedback.
  const { error: submissionError } = await admin
    .from("classroom_submissions")
    .upsert(
      {
        school_id: student.school_id,
        assignment_id: assignment.id,
        student_id: student.id,
        answer_text: answerText,
        submitted_at: new Date().toISOString(),
        score: null,
        feedback: null,
        marked_by: null,
        marked_at: null,
        status: "submitted",
      },
      { onConflict: "assignment_id,student_id" }
    );

  if (submissionError) {
    console.error("Assignment submission failed:", submissionError.message);
    return {
      success: false,
      message: "Your work could not be submitted. Please try again.",
    };
  }

  revalidatePath(`/student/classrooms/${roomId}`);

  return {
    success: true,
    message: "Your assignment has been submitted successfully.",
  };
}