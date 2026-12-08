
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function joinClassroomWithCode(formData: FormData) {
  const joinCode = String(formData.get("joinCode") || "")
    .trim()
    .toUpperCase();

  if (!/^[A-F0-9]{8}$/.test(joinCode)) {
    return {
      success: false,
      message: "Enter a valid 8-character classroom code.",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      success: false,
      message: "Please sign in to your student account.",
    };
  }

  const admin = createAdminClient();

  const { data: student, error: studentError } = await admin
    .from("students")
    .select("id, school_id, class_id, status, must_change_password")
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
      message: "Your active student account could not be verified.",
    };
  }

  const { data: school, error: schoolError } = await admin
    .from("schools")
    .select("id")
    .eq("id", student.school_id)
    .eq("status", "approved")
    .maybeSingle();

  if (schoolError || !school) {
    return {
      success: false,
      message: "Your school is not currently approved.",
    };
  }

  const { data: room, error: roomError } = await admin
    .from("classroom_rooms")
    .select("id, school_id, class_id, title, status")
    .eq("join_code", joinCode)
    .eq("school_id", student.school_id)
    .eq("status", "active")
    .maybeSingle();

  if (roomError || !room) {
    return {
      success: false,
      message: "No active classroom with that code was found in your school.",
    };
  }

  const { data: existing, error: existingError } = await admin
    .from("classroom_room_enrolments")
    .select("id, status")
    .eq("room_id", room.id)
    .eq("student_id", student.id)
    .maybeSingle();

  if (existingError) {
    return {
      success: false,
      message: "Unable to check your classroom enrolment. Please try again.",
    };
  }

  if (existing?.status === "active") {
    return {
      success: false,
      message: "You have already joined this classroom.",
    };
  }

  if (existing?.status === "removed") {
    const { error: restoreError } = await admin
      .from("classroom_room_enrolments")
      .update({
        status: "active",
        enrolled_via: "join_code",
        enrolled_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .eq("school_id", student.school_id);

    if (restoreError) {
      return {
        success: false,
        message: "Unable to restore your classroom access. Please try again.",
      };
    }
  } else {
    const { error: enrolmentError } = await admin
      .from("classroom_room_enrolments")
      .insert({
        school_id: student.school_id,
        room_id: room.id,
        student_id: student.id,
        enrolled_via: "join_code",
        status: "active",
      });

    if (enrolmentError) {
      console.error("Classroom join failed:", enrolmentError.message);

      return {
        success: false,
        message: "Unable to join this classroom. Please try again.",
      };
    }
  }

  revalidatePath("/student/dashboard");
  revalidatePath("/student/classrooms");

  return {
    success: true,
    message: `You have successfully joined ${room.title}.`,
  };
}
