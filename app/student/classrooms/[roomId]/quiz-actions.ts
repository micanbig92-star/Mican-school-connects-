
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
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

function readField(formData: FormData, name: string) {
  const value = formData.get(name);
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

    for (const option of question.options) {
      if (!option || typeof option !== "object") return null;

      const current = option as Record<string, unknown>;

      if (
        typeof current.id !== "string" ||
        !current.id ||
        current.id.length > 100 ||
        optionIds.has(current.id) ||
        typeof current.text !== "string" ||
        !current.text.trim() ||
        current.text.length > 1000
      ) {
        return null;
      }

      optionIds.add(current.id);

      options.push({
        id: current.id,
        text: current.text.trim(),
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

async function getAuthorisedStudent(roomId: string) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Please sign in again." as const };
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
      error: "Your student account is not authorised." as const,
    };
  }

  const { data: school } = await admin
    .from("schools")
    .select("id")
    .eq("id", student.school_id)
    .eq("status", "approved")
    .maybeSingle();

  if (!school) {
    return { error: "Your school is not approved." as const };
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
      error: "You are not enrolled in this classroom." as const,
    };
  }

  return { admin, student };
}

function getPublicQuestions(questions: QuizQuestion[]) {
  return questions.map((question) => ({
    id: question.id,
    question: question.question,
    options: question.options,
  }));
}

function getQuizAvailability(quiz: {
  status: string;
  opens_at: string | null;
  closes_at: string | null;
}) {
  const now = Date.now();

  if (quiz.status !== "published") {
    return "This quiz is not currently available.";
  }

  if (quiz.opens_at && now < new Date(quiz.opens_at).getTime()) {
    return "This quiz has not opened yet.";
  }

  if (quiz.closes_at && now >= new Date(quiz.closes_at).getTime()) {
    return "The quiz closing time has passed.";
  }

  return null;
}

export async function startClassroomQuiz(formData: FormData) {
  const roomId = readField(formData, "roomId");
  const quizId = readField(formData, "quizId");

  if (!validId(roomId) || !validId(quizId)) {
    return { success: false, message: "Invalid classroom or quiz." };
  }

  const auth = await getAuthorisedStudent(roomId);

  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const { data: quiz, error: quizError } = await auth.admin
    .from("classroom_quizzes")
    .select(
      "id, school_id, room_id, title, instructions, questions, duration_minutes, max_score, opens_at, closes_at, status"
    )
    .eq("id", quizId)
    .eq("school_id", auth.student.school_id)
    .eq("room_id", roomId)
    .maybeSingle();

  if (quizError || !quiz) {
    return { success: false, message: "Quiz not found." };
  }

  const availabilityError = getQuizAvailability(quiz);

  if (availabilityError) {
    return { success: false, message: availabilityError };
  }

  const questions = validateQuestions(quiz.questions);

  if (!questions) {
    return {
      success: false,
      message: "This quiz has invalid questions. Please contact your teacher.",
    };
  }

  const { data: existing, error: existingError } = await auth.admin
    .from("classroom_quiz_attempts")
    .select("id, answers, score, started_at, submitted_at, status")
    .eq("quiz_id", quiz.id)
    .eq("school_id", auth.student.school_id)
    .eq("student_id", auth.student.id)
    .maybeSingle();

  if (existingError) {
    return {
      success: false,
      message: "Could not check your previous quiz attempt.",
    };
  }

  if (existing && existing.status !== "in_progress") {
    return {
      success: false,
      message: "You have already submitted this quiz.",
      alreadySubmitted: true,
      score: existing.score,
      submittedAt: existing.submitted_at,
    };
  }

  let attempt = existing;

  if (!attempt) {
    const { data: created, error: createError } = await auth.admin
      .from("classroom_quiz_attempts")
      .insert({
        school_id: auth.student.school_id,
        quiz_id: quiz.id,
        student_id: auth.student.id,
        answers: {},
        status: "in_progress",
      })
      .select("id, answers, started_at, status")
      .single();

    if (createError || !created) {
      // A simultaneous request may have created the attempt first.
      const { data: retry } = await auth.admin
        .from("classroom_quiz_attempts")
        .select("id, answers, score, started_at, submitted_at, status")
        .eq("quiz_id", quiz.id)
        .eq("school_id", auth.student.school_id)
        .eq("student_id", auth.student.id)
        .maybeSingle();

      if (!retry || retry.status !== "in_progress") {
        return {
          success: false,
          message: "Could not start this quiz. Please try again.",
        };
      }

      attempt = retry;
    } else {
      attempt = created;
    }
  }

  const startedAt = new Date(attempt.started_at).getTime();
  const deadline = startedAt + quiz.duration_minutes * 60 * 1000;

  return {
    success: true,
    message: "Quiz ready.",
    quiz: {
      id: quiz.id,
      title: quiz.title,
      instructions: quiz.instructions,
      durationMinutes: quiz.duration_minutes,
      maxScore: Number(quiz.max_score),
      questions: getPublicQuestions(questions),
    },
    attempt: {
      id: attempt.id,
      answers: attempt.answers || {},
      startedAt: attempt.started_at,
      deadline: new Date(deadline).toISOString(),
    },
  };
}

export async function submitClassroomQuiz(formData: FormData) {
  const roomId = readField(formData, "roomId");
  const quizId = readField(formData, "quizId");
  const answersText = readField(formData, "answers");

  if (!validId(roomId) || !validId(quizId)) {
    return { success: false, message: "Invalid classroom or quiz." };
  }

  if (!answersText || answersText.length > 100000) {
    return { success: false, message: "Invalid quiz answers." };
  }

  let submittedAnswers: unknown;

  try {
    submittedAnswers = JSON.parse(answersText);
  } catch {
    return { success: false, message: "The answers could not be read." };
  }

  if (
    !submittedAnswers ||
    typeof submittedAnswers !== "object" ||
    Array.isArray(submittedAnswers)
  ) {
    return { success: false, message: "Invalid answer format." };
  }

  const auth = await getAuthorisedStudent(roomId);

  if ("error" in auth) {
    return { success: false, message: auth.error };
  }

  const { data: quiz, error: quizError } = await auth.admin
    .from("classroom_quizzes")
    .select(
      "id, school_id, room_id, questions, duration_minutes, max_score, opens_at, closes_at, status"
    )
    .eq("id", quizId)
    .eq("school_id", auth.student.school_id)
    .eq("room_id", roomId)
    .maybeSingle();

  if (quizError || !quiz) {
    return { success: false, message: "Quiz not found." };
  }

  if (quiz.status !== "published") {
    return { success: false, message: "This quiz is no longer available." };
  }

  const questions = validateQuestions(quiz.questions);

  if (!questions) {
    return { success: false, message: "This quiz has invalid questions." };
  }

  const { data: attempt, error: attemptError } = await auth.admin
    .from("classroom_quiz_attempts")
    .select("id, started_at, submitted_at, status")
    .eq("quiz_id", quiz.id)
    .eq("school_id", auth.student.school_id)
    .eq("student_id", auth.student.id)
    .maybeSingle();

  if (attemptError || !attempt) {
    return {
      success: false,
      message: "Start the quiz before submitting your answers.",
    };
  }

  if (attempt.status !== "in_progress" || attempt.submitted_at) {
    return {
      success: false,
      message: "This quiz attempt has already been submitted.",
    };
  }

  const now = Date.now();
  const startedAt = new Date(attempt.started_at).getTime();
  const deadline = startedAt + quiz.duration_minutes * 60 * 1000;

  if (
    !Number.isFinite(startedAt) ||
    now < startedAt ||
    now > deadline ||
    (quiz.closes_at && now >= new Date(quiz.closes_at).getTime())
  ) {
    return {
      success: false,
      message: "Your quiz time has expired. Your answers were not changed.",
      expired: true,
    };
  }

  const answers = submittedAnswers as Record<string, unknown>;
  const validAnswers: Record<string, string> = {};

  for (const question of questions) {
    const selected = answers[question.id];

    if (selected === undefined || selected === null || selected === "") {
      continue;
    }

    if (typeof selected !== "string") {
      return { success: false, message: "An answer has an invalid format." };
    }

    const optionExists = question.options.some(
      (option) => option.id === selected
    );

    if (!optionExists) {
      return {
        success: false,
        message: "An answer does not belong to this quiz.",
      };
    }

    validAnswers[question.id] = selected;
  }

  // The server calculates the score. The browser cannot submit a score.
  const correctCount = questions.filter(
    (question) =>
      validAnswers[question.id] === question.correctOptionId
  ).length;

  const maxScore = Number(quiz.max_score);

  if (!Number.isFinite(maxScore) || maxScore < 0) {
    return { success: false, message: "The quiz score is invalid." };
  }

  const score =
    questions.length > 0
      ? Math.round((correctCount / questions.length) * maxScore * 100) / 100
      : 0;

  const { error: updateError } = await auth.admin
    .from("classroom_quiz_attempts")
    .update({
      answers: validAnswers,
      score,
      submitted_at: new Date(now).toISOString(),
      status: "marked",
    })
    .eq("id", attempt.id)
    .eq("school_id", auth.student.school_id)
    .eq("student_id", auth.student.id)
    .eq("status", "in_progress");

  if (updateError) {
    return {
      success: false,
      message: "Your quiz could not be submitted. Please try again.",
    };
  }

  revalidatePath(`/student/classrooms/${roomId}`);
  revalidatePath(`/teacher-portal/classrooms/${roomId}`);

  return {
    success: true,
    message: "Your quiz was submitted and marked successfully.",
    score,
    maxScore,
    correctCount,
    totalQuestions: questions.length,
  };
}
