
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type QuizOption = {
  id: string;
  text: string;
};

type QuizQuestion = {
  id: string;
  question: string;
  options: QuizOption[];
  correctOptionId: string;
};

function validId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function field(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function validateQuestions(value: unknown): QuizQuestion[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) {
    return null;
  }

  const questions: QuizQuestion[] = [];
  const questionIds = new Set<string>();

  for (const item of value) {
    if (!item || typeof item !== "object") return null;

    const question = item as Record<string, unknown>;

    if (
      typeof question.id !== "string" ||
      !question.id ||
      question.id.length > 100 ||
      questionIds.has(question.id) ||
      typeof question.question !== "string" ||
      !question.question.trim() ||
      question.question.length > 5000 ||
      !Array.isArray(question.options) ||
      question.options.length < 2 ||
      question.options.length > 6 ||
      typeof question.correctOptionId !== "string"
    ) {
      return null;
    }

    questionIds.add(question.id);

    const options: QuizOption[] = [];
    const optionIds = new Set<string>();

    for (const itemOption of question.options) {
      if (!itemOption || typeof itemOption !== "object") {
        return null;
      }

      const option = itemOption as Record<string, unknown>;

      if (
        typeof option.id !== "string" ||
        !option.id ||
        option.id.length > 100 ||
        optionIds.has(option.id) ||
        typeof option.text !== "string" ||
        !option.text.trim() ||
        option.text.length > 1000
      ) {
        return null;
      }

      optionIds.add(option.id);

      options.push({
        id: option.id,
        text: option.text.trim(),
      });
    }

    if (!optionIds.has(question.correctOptionId)) {
      return null;
    }

    questions.push({
      id: question.id,
      question: question.question.trim(),
      options,
      correctOptionId: question.correctOptionId,
    });
  }

  return questions;
}

async function getAuthorisedTeacher() {
  const supabase = await createClient();

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { error: "Please sign in again." as const };
  }

  const admin = createAdminClient();

  const { data: teacher } = await admin
    .from("teachers")
    .select("id, school_id, status, must_change_password")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (
    !teacher ||
    teacher.status !== "active" ||
    teacher.must_change_password
  ) {
    return {
      error: "Your teacher account is not authorised." as const,
    };
  }

  const { data: school } = await admin
    .from("schools")
    .select("id")
    .eq("id", teacher.school_id)
    .eq("status", "approved")
    .maybeSingle();

  if (!school) {
    return { error: "Your school is not approved." as const };
  }

  const { data: membership } = await admin
    .from("school_memberships")
    .select("id")
    .eq("user_id", user.id)
    .eq("school_id", teacher.school_id)
    .eq("role", "teacher")
    .eq("status", "active")
    .maybeSingle();

  if (!membership) {
    return {
      error: "Your teaching access is not active." as const,
    };
  }

  return { admin, teacher };
}

async function getTeacherRoom(roomId: string) {
  const auth = await getAuthorisedTeacher();

  if ("error" in auth) return auth;

  const { data: room } = await auth.admin
    .from("classroom_rooms")
    .select("id")
    .eq("id", roomId)
    .eq("school_id", auth.teacher.school_id)
    .eq("teacher_id", auth.teacher.id)
    .maybeSingle();

  if (!room) {
    return {
      error: "Classroom not found or access denied." as const,
    };
  }

  return auth;
}

function parseDate(value: string) {
  if (!value) return null;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return undefined;
  }

  return date.toISOString();
}

export async function saveClassroomQuiz(formData: FormData) {
  const roomId = field(formData, "roomId");
  const quizId = field(formData, "quizId");
  const title = field(formData, "title");
  const instructions = field(formData, "instructions");
  const questionsText = field(formData, "questions");
  const durationMinutes = Number(field(formData, "durationMinutes"));
  const maxScore = Number(field(formData, "maxScore"));
  const opensAtText = field(formData, "opensAt");
  const closesAtText = field(formData, "closesAt");
  const status = field(formData, "status");

  if (!validId(roomId)) {
    return { success: false, message: "Invalid classroom." };
  }

  if (quizId && !validId(quizId)) {
    return { success: false, message: "Invalid quiz." };
  }

  if (!title || title.length < 2 || title.length > 180) {
    return {
      success: false,
      message: "Quiz title must contain 2–180 characters.",
    };
  }

  if (instructions.length > 10000) {
    return {
      success: false,
      message: "Instructions must not exceed 10,000 characters.",
    };
  }

  if (
    !Number.isInteger(durationMinutes) ||
    durationMinutes < 1 ||
    durationMinutes > 360
  ) {
    return {
      success: false,
      message: "Quiz duration must be between 1 and 360 minutes.",
    };
  }

  if (
    !Number.isFinite(maxScore) ||
    maxScore <= 0 ||
    maxScore > 100000
  ) {
    return {
      success: false,
      message: "Enter a valid maximum score greater than zero.",
    };
  }

  if (status !== "draft" && status !== "published") {
    return {
      success: false,
      message: "Invalid quiz status.",
    };
  }

  if (!questionsText || questionsText.length > 500000) {
    return {
      success: false,
      message: "Add valid quiz questions.",
    };
  }

  let parsedQuestions: unknown;

  try {
    parsedQuestions = JSON.parse(questionsText);
  } catch {
    return {
      success: false,
      message: "The quiz questions could not be read.",
    };
  }

  const questions = validateQuestions(parsedQuestions);

  if (!questions) {
    return {
      success: false,
      message:
        "Check your questions. Each question needs 2–6 options and one correct answer.",
    };
  }

  const opensAt = parseDate(opensAtText);
  const closesAt = parseDate(closesAtText);

  if (opensAt === undefined || closesAt === undefined) {
    return {
      success: false,
      message: "Enter valid opening and closing dates.",
    };
  }

  if (
    opensAt &&
    closesAt &&
    new Date(closesAt).getTime() <= new Date(opensAt).getTime()
  ) {
    return {
      success: false,
      message: "The closing time must be after the opening time.",
    };
  }

  const auth = await getTeacherRoom(roomId);

  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const { admin, teacher } = auth;

  if (quizId) {
    const { data: existing } = await admin
      .from("classroom_quizzes")
      .select("id, status")
      .eq("id", quizId)
      .eq("school_id", teacher.school_id)
      .eq("room_id", roomId)
      .eq("teacher_id", teacher.id)
      .maybeSingle();

    if (!existing) {
      return { success: false, message: "Quiz not found." };
    }

    const { count, error: countError } = await admin
      .from("classroom_quiz_attempts")
      .select("id", { count: "exact", head: true })
      .eq("school_id", teacher.school_id)
      .eq("quiz_id", quizId);

    if (countError) {
      return {
        success: false,
        message: "Could not check existing quiz attempts.",
      };
    }

    if ((count || 0) > 0) {
      return {
        success: false,
        message:
          "Students have already attempted this quiz. Its questions and settings are locked to protect their results. You can close the quiz instead.",
      };
    }

    const { error } = await admin
      .from("classroom_quizzes")
      .update({
        title,
        instructions: instructions || null,
        questions,
        duration_minutes: durationMinutes,
        max_score: maxScore,
        opens_at: opensAt,
        closes_at: closesAt,
        status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", quizId)
      .eq("school_id", teacher.school_id)
      .eq("room_id", roomId)
      .eq("teacher_id", teacher.id);

    if (error) {
      return {
        success: false,
        message: "Could not update this quiz.",
      };
    }
  } else {
    const { error } = await admin
      .from("classroom_quizzes")
      .insert({
        school_id: teacher.school_id,
        room_id: roomId,
        teacher_id: teacher.id,
        title,
        instructions: instructions || null,
        questions,
        duration_minutes: durationMinutes,
        max_score: maxScore,
        opens_at: opensAt,
        closes_at: closesAt,
        status,
      });

    if (error) {
      return {
        success: false,
        message: "Could not create this quiz.",
      };
    }
  }

  revalidatePath(`/teacher-portal/classrooms/${roomId}`);
  revalidatePath(`/student/classrooms/${roomId}`);

  return {
    success: true,
    message:
      status === "published"
        ? "Quiz published successfully."
        : "Quiz draft saved successfully.",
  };
}

export async function changeClassroomQuizStatus(formData: FormData) {
  const roomId = field(formData, "roomId");
  const quizId = field(formData, "quizId");
  const status = field(formData, "status");

  if (!validId(roomId) || !validId(quizId)) {
    return {
      success: false,
      message: "Invalid classroom or quiz.",
    };
  }

  if (status !== "published" && status !== "closed") {
    return {
      success: false,
      message: "Invalid quiz status.",
    };
  }

  const auth = await getTeacherRoom(roomId);

  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const { data: quiz } = await auth.admin
    .from("classroom_quizzes")
    .select("id, status, questions")
    .eq("id", quizId)
    .eq("school_id", auth.teacher.school_id)
    .eq("room_id", roomId)
    .eq("teacher_id", auth.teacher.id)
    .maybeSingle();

  if (!quiz) {
    return { success: false, message: "Quiz not found." };
  }

  if (status === "published") {
    if (!validateQuestions(quiz.questions)) {
      return {
        success: false,
        message: "This quiz has invalid questions and cannot be published.",
      };
    }
  }

  const { error } = await auth.admin
    .from("classroom_quizzes")
    .update({
      status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", quizId)
    .eq("school_id", auth.teacher.school_id)
    .eq("room_id", roomId)
    .eq("teacher_id", auth.teacher.id);

  if (error) {
    return {
      success: false,
      message: "Could not update the quiz status.",
    };
  }

  revalidatePath(`/teacher-portal/classrooms/${roomId}`);
  revalidatePath(`/student/classrooms/${roomId}`);

  return {
    success: true,
    message:
      status === "published"
        ? "Quiz published."
        : "Quiz closed. Students can no longer start it.",
  };
}

export async function deleteClassroomQuiz(formData: FormData) {
  const roomId = field(formData, "roomId");
  const quizId = field(formData, "quizId");

  if (!validId(roomId) || !validId(quizId)) {
    return {
      success: false,
      message: "Invalid classroom or quiz.",
    };
  }

  const auth = await getTeacherRoom(roomId);

  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const { data: quiz } = await auth.admin
    .from("classroom_quizzes")
    .select("id")
    .eq("id", quizId)
    .eq("school_id", auth.teacher.school_id)
    .eq("room_id", roomId)
    .eq("teacher_id", auth.teacher.id)
    .maybeSingle();

  if (!quiz) {
    return { success: false, message: "Quiz not found." };
  }

  const { count, error: countError } = await auth.admin
    .from("classroom_quiz_attempts")
    .select("id", { count: "exact", head: true })
    .eq("school_id", auth.teacher.school_id)
    .eq("quiz_id", quizId);

  if (countError) {
    return {
      success: false,
      message: "Could not check quiz attempts.",
    };
  }

  if ((count || 0) > 0) {
    return {
      success: false,
      message:
        "This quiz has student attempts. It cannot be deleted because the assessment records must be preserved. Close it instead.",
    };
  }

  const { error } = await auth.admin
    .from("classroom_quizzes")
    .delete()
    .eq("id", quizId)
    .eq("school_id", auth.teacher.school_id)
    .eq("room_id", roomId)
    .eq("teacher_id", auth.teacher.id);

  if (error) {
    return {
      success: false,
      message: "Could not delete this quiz.",
    };
  }

  revalidatePath(`/teacher-portal/classrooms/${roomId}`);
  revalidatePath(`/student/classrooms/${roomId}`);

  return {
    success: true,
    message: "Quiz deleted successfully.",
  };
}
