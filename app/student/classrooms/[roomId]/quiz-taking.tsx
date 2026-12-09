
"use client";

import { useEffect, useState, useTransition } from "react";
import {
  startClassroomQuiz,
  submitClassroomQuiz,
} from "./quiz-actions";

type QuizOption = {
  id: string;
  text: string;
};

type QuizQuestion = {
  id: string;
  question: string;
  options: QuizOption[];
};

type QuizData = {
  id: string;
  title: string;
  instructions: string | null;
  durationMinutes: number;
  maxScore: number;
  questions: QuizQuestion[];
};

type AttemptData = {
  id: string;
  answers: Record<string, string>;
  startedAt: string;
  deadline: string;
};

type Props = {
  roomId: string;
  quizId: string;
  title: string;
  durationMinutes: number;
  maxScore: number;
  opensAt: string | null;
  closesAt: string | null;
};

export default function QuizTaking({
  roomId,
  quizId,
  title,
  durationMinutes,
  maxScore,
  opensAt,
  closesAt,
}: Props) {
  const [quiz, setQuiz] = useState<QuizData | null>(null);
  const [attempt, setAttempt] = useState<AttemptData | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [remaining, setRemaining] = useState(durationMinutes * 60);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<{
    score: number;
    maxScore: number;
    correctCount: number;
    totalQuestions: number;
  } | null>(null);

  const [isPending, startTransition] = useTransition();
  const [started, setStarted] = useState(false);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (!attempt || finished) return;

    const updateTimer = () => {
      const seconds = Math.max(
        0,
        Math.ceil(
          (new Date(attempt.deadline).getTime() - Date.now()) / 1000
        )
      );

      setRemaining(seconds);
    };

    updateTimer();

    const timer = window.setInterval(updateTimer, 1000);

    return () => window.clearInterval(timer);
  }, [attempt, finished]);

  function startQuiz() {
    setMessage("");

    const formData = new FormData();
    formData.set("roomId", roomId);
    formData.set("quizId", quizId);

    startTransition(async () => {
      try {
        const response = await startClassroomQuiz(formData);

        if (!response.success) {
          setMessage(response.message || "Unable to start this quiz.");
          return;
        }

        if (response.alreadySubmitted) {
          setMessage(
            `You have already submitted this quiz. Previous score: ${
              response.score ?? "Not available"
            }`
          );
          return;
        }

        if (!response.quiz || !response.attempt) {
          setMessage("The quiz response was incomplete. Please try again.");
          return;
        }

        setQuiz(response.quiz as QuizData);
        setAttempt(response.attempt as AttemptData);
        setAnswers(
          (response.attempt.answers || {}) as Record<string, string>
        );
        setRemaining(
          Math.max(
            0,
            Math.ceil(
              (new Date(response.attempt.deadline).getTime() - Date.now()) /
                1000
            )
          )
        );
        setStarted(true);
      } catch {
        setMessage("A connection error occurred. Please try again.");
      }
    });
  }

  function submitQuiz() {
    if (!quiz || !attempt || finished) return;

    const confirmed = window.confirm(
      "Are you sure you want to submit your quiz? You cannot change your answers after submission."
    );

    if (!confirmed) return;

    sendAnswers();
  }

  function sendAnswers() {
    if (!quiz || !attempt || finished) return;

    const formData = new FormData();
    formData.set("roomId", roomId);
    formData.set("quizId", quizId);
    formData.set("answers", JSON.stringify(answers));

    startTransition(async () => {
      try {
        const response = await submitClassroomQuiz(formData);

        if (!response.success) {
          setMessage(response.message || "Your quiz could not be submitted.");
          return;
        }

        setResult({
          score: response.score ?? 0,
          maxScore: response.maxScore ?? quiz.maxScore,
          correctCount: response.correctCount ?? 0,
          totalQuestions: response.totalQuestions ?? quiz.questions.length,
        });

        setFinished(true);
        setMessage(response.message || "Quiz submitted successfully.");
      } catch {
        setMessage("A connection error occurred. Please try again.");
      }
    });
  }

  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;

  const timeLabel = `${String(minutes).padStart(2, "0")}:${String(
    seconds
  ).padStart(2, "0")}`;

  const answeredCount = Object.keys(answers).filter(
    (questionId) => answers[questionId]
  ).length;

  const availableNow =
    (!opensAt || Date.now() >= new Date(opensAt).getTime()) &&
    (!closesAt || Date.now() < new Date(closesAt).getTime());

  if (finished && result) {
    return (
      <div className="mt-5 rounded-xl border border-emerald-700 bg-emerald-950/40 p-5">
        <h3 className="text-xl font-bold text-emerald-300">
          Quiz submitted successfully
        </h3>

        <p className="mt-4 text-3xl font-bold">
          {result.score} / {result.maxScore}
        </p>

        <p className="mt-2 text-sm text-slate-300">
          Correct answers: {result.correctCount} of {result.totalQuestions}
        </p>

        <p className="mt-3 text-sm text-slate-400">
          Your answers have been automatically marked.
        </p>
      </div>
    );
  }

  if (!started) {
    return (
      <div className="mt-5 rounded-xl border border-slate-700 bg-slate-900 p-5">
        <h3 className="text-lg font-semibold">{title}</h3>

        <div className="mt-3 flex flex-wrap gap-4 text-sm text-slate-400">
          <span>{durationMinutes} minutes</span>
          <span>Maximum score: {maxScore}</span>
        </div>

        {message && (
          <p className="mt-4 rounded-lg bg-amber-950/40 p-3 text-sm text-amber-300">
            {message}
          </p>
        )}

        <button
          type="button"
          onClick={startQuiz}
          disabled={isPending || !availableNow}
          className="mt-5 rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending
            ? "Opening quiz..."
            : availableNow
              ? "Start Quiz"
              : "Quiz Not Available"}
        </button>
      </div>
    );
  }

  if (!quiz || !attempt) return null;

  return (
    <div className="mt-5 rounded-xl border border-slate-700 bg-slate-900 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xl font-bold">{quiz.title}</h3>
          <p className="mt-1 text-sm text-slate-400">
            Answer the questions and submit before time expires.
          </p>
        </div>

        <div
          className={`rounded-lg px-4 py-3 text-lg font-bold ${
            remaining <= 60
              ? "bg-red-950 text-red-300"
              : "bg-slate-800 text-blue-300"
          }`}
        >
          <span className="text-xs font-medium">TIME LEFT</span>
          <div>{timeLabel}</div>
        </div>
      </div>

      {quiz.instructions && (
        <div className="mt-4 rounded-lg bg-slate-800 p-4 text-sm text-slate-300">
          {quiz.instructions}
        </div>
      )}

      <div className="mt-4 flex items-center justify-between text-sm text-slate-400">
        <span>
          Answered: {answeredCount} / {quiz.questions.length}
        </span>
        <span>Maximum score: {quiz.maxScore}</span>
      </div>

      <div className="mt-5 space-y-5">
        {quiz.questions.map((question, index) => (
          <section
            key={question.id}
            className="rounded-xl border border-slate-700 bg-slate-800 p-4"
          >
            <p className="font-semibold leading-7">
              {index + 1}. {question.question}
            </p>

            <div className="mt-4 space-y-3">
              {question.options.map((option) => (
                <label
                  key={option.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${
                    answers[question.id] === option.id
                      ? "border-blue-500 bg-blue-950/40"
                      : "border-slate-700 bg-slate-900"
                  }`}
                >
                  <input
                    type="radio"
                    name={question.id}
                    value={option.id}
                    checked={answers[question.id] === option.id}
                    disabled={isPending || remaining <= 0}
                    onChange={() =>
                      setAnswers((previous) => ({
                        ...previous,
                        [question.id]: option.id,
                      }))
                    }
                    className="mt-1"
                  />

                  <span className="text-sm text-slate-200">
                    {option.text}
                  </span>
                </label>
              ))}
            </div>
          </section>
        ))}
      </div>

      {remaining <= 0 && (
        <p className="mt-5 rounded-lg bg-red-950/40 p-3 text-sm text-red-300">
          Your countdown has ended. Please contact your teacher or school
          administrator for assistance with submission.
        </p>
      )}

      {message && (
        <p className="mt-4 rounded-lg bg-amber-950/40 p-3 text-sm text-amber-300">
          {message}
        </p>
      )}

      <button
        type="button"
        onClick={submitQuiz}
        disabled={isPending || remaining <= 0}
        className="mt-6 w-full rounded-lg bg-emerald-600 px-5 py-3 font-bold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isPending ? "Submitting..." : "Submit Quiz"}
      </button>

      <p className="mt-3 text-center text-xs text-slate-500">
        Review your answers before submitting. Submitted answers cannot be
        changed.
      </p>
    </div>
  );
}
