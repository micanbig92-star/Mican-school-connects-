
"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function changeTeacherPassword(formData: FormData) {
  const password = String(formData.get("password") || "");
  const confirmPassword = String(formData.get("confirmPassword") || "");

  if (password.length < 12 || password.length > 72) {
    return {
      success: false,
      message: "Your new password must be between 12 and 72 characters.",
    };
  }

  if (password !== confirmPassword) {
    return {
      success: false,
      message: "The passwords do not match.",
    };
  }

  const supabase = await createClient();
  const { data: userData, error: userError } =
    await supabase.auth.getUser();

  if (userError || !userData.user) {
    redirect("/sign-in");
  }

  const userId = userData.user.id;
  const admin = createAdminClient();

  const { data: teacher, error: teacherError } = await admin
    .from("teachers")
    .select("id, school_id, must_change_password, status")
    .eq("auth_user_id", userId)
    .maybeSingle();

  if (teacherError || !teacher) {
    return {
      success: false,
      message: "Your teacher account could not be verified.",
    };
  }

  if (teacher.status !== "active") {
    return {
      success: false,
      message: "Your teacher account is not active. Contact your school administrator.",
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
      success: false,
      message: "Your school account is not currently approved.",
    };
  }

  const { data: membership, error: membershipError } = await admin
    .from("school_memberships")
    .select("id")
    .eq("user_id", userId)
    .eq("school_id", teacher.school_id)
    .eq("role", "teacher")
    .eq("status", "active")
    .maybeSingle();

  if (membershipError || !membership) {
    return {
      success: false,
      message: "Your teacher access is not active. Contact your school administrator.",
    };
  }

  if (!teacher.must_change_password) {
    redirect("/teacher-portal");
  }

  const { error: passwordError } = await supabase.auth.updateUser({
    password,
  });

  if (passwordError) {
    return {
      success: false,
      message: "Unable to update your password. Please try again.",
    };
  }

  const { error: updateError } = await admin
    .from("teachers")
    .update({
      must_change_password: false,
      temporary_password_encrypted: null,
    })
    .eq("id", teacher.id)
    .eq("school_id", teacher.school_id)
    .eq("auth_user_id", userId);

  if (updateError) {
    console.error(
      "Teacher password status update failed:",
      updateError.message
    );

    return {
      success: false,
      message:
        "Your password was changed, but account setup could not be completed. Please contact your school administrator.",
    };
  }

  redirect("/teacher-portal");
}
