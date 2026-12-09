
"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";

import {
  startClassroomQuiz,
  saveClassroomQuizAnswers,
  submitClassroomQuiz,
} from "./quiz-actions";

type QuizOption = { id: string; text: string };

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

type QuizResult = {
  score: number;
  maxScore: number;
  correctCount: number;
  totalQuestions: number;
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
  const [result, setResult] = useState<QuizResult | null>(null);
  const [started, setStarted] = useState(false);
  const [finished, setFinished] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPending, startTransition] = useTransition();

  const latestAnswersRef = useRef<Record<string, string>>({});
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const submittingRef = useRef(false);
  const autoSubmitStartedRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const deadlineReached = remaining <= 0;

  const availableNow =
    (!opensAt || Date.now() >= new Date(opensAt).getTime()) &&
    (!closesAt || Date.now() < new Date(closesAt).getTime());

  const answeredCount = Object.values(answers).filter(Boolean).length;

  const timeLabel = `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(
    remaining % 60
  ).padStart(2, "0")}`;

  const saveAnswers = useCallback(
    (nextAnswers: Record<string, string>) => {
      const snapshot = { ...nextAnswers };
      latestAnswersRef.current = snapshot;

      saveQueueRef.current = saveQueueRef.current
        .catch(() => undefined)
        .then(async () => {
          if (!mountedRef.current) return;

          const formData = new FormData();
          formData.set("roomId", roomId);
          formData.set("quizId", quizId);
          formData.set("answers", JSON.stringify(snapshot));

          try {
            const response = await saveClassroomQuizAnswers(formData);

            if (!mountedRef.current) return;

            if (!response.success) {
              if (!submittingRef.current) {
                setMessage(
                  response.message || "Your latest answer could not be saved."
                );
              }
            } else if (!submittingRef.current) {
              setMessage("Answers saved.");
            }
          } catch {
            if (mountedRef.current && !submittingRef.current) {
              setMessage(
                "Connection issue. Your latest answer may not be saved."
              );
            }
          }
        });

      return saveQueueRef.current;
    },
    [roomId, quizId]
  );

  function startQuiz() {
    setMessage("");

    const formData = new FormData();
    formData.set("roomId", roomId);
    formData.set("quizId", quizId);

    startTransition(async () => {
      try {
        const response = await startClassroomQuiz(formData);

        if (
          "alreadySubmitted" in response &&
          response.alreadySubmitted === true
        ) {
          setMessage(
            `You have already submitted this quiz. Previous score: ${
              typeof response.score === "number"
                ? response.score
                : "Not available"
            }`
          );
          return;
        }

        if (!response.success) {
          setMessage(response.message || "Unable to start this quiz.");
          return;
        }

        if (
          !("quiz" in response) ||
          !response.quiz ||
          !("attempt" in response) ||
          !response.attempt
        ) {
          setMessage("The quiz response was incomplete. Please try again.");
          return;
        }

        const quizData = response.quiz;
        const attemptData = response.attempt;

        const initialAnswers =
          (attemptData.answers || {}) as Record<string, string>;

        setQuiz(quizData as QuizData);
        setAttempt(attemptData as AttemptData);

        latestAnswersRef.current = initialAnswers;
        setAnswers(initialAnswers);

        setRemaining(
          Math.max(
            0,
            Math.ceil(
              (new Date(attemptData.deadline).getTime() - Date.now()) / 1000
            )
          )
        );

        submittingRef.current = false;
        autoSubmitStartedRef.current = false;
        setIsSubmitting(false);
        setStarted(true);
      } catch {
        setMessage("A connection error occurred. Please try again.");
      }
    });
  }

  const sendAnswers = useCallback(
    async (automatic: boolean) => {
      if (!quiz || !attempt || finished || submittingRef.current) return;

      submittingRef.current = true;
      setIsSubmitting(true);

      setMessage(
        automatic
          ? "Time has expired. Submitting your saved answers..."
          : "Submitting your quiz..."
      );

      try {
        await saveQueueRef.current.catch(() => undefined);

        const formData = new FormData();
        formData.set("roomId", roomId);
        formData.set("quizId", quizId);
        formData.set("answers", JSON.stringify(latestAnswersRef.current));

        const response = await submitClassroomQuiz(formData);

        if (!response.success) {
          submittingRef.current = false;

          if (mountedRef.current) {
            setIsSubmitting(false);
            setMessage(
              response.message || "Your quiz could not be submitted."
            );

            if (automatic) {
              autoSubmitStartedRef.current = false;
            }
          }

          return;
        }

        if (
          !("score" in response) ||
          typeof response.score !== "number" ||
          !("maxScore" in response) ||
          typeof response.maxScore !== "number" ||
          !("correctCount" in response) ||
          typeof response.correctCount !== "number" ||
          !("totalQuestions" in response) ||
          typeof response.totalQuestions !== "number"
        ) {
          submittingRef.current = false;

          if (mountedRef.current) {
            setIsSubmitting(false);
            setMessage(
              "The marking result was incomplete. Please contact your teacher."
            );

            if (automatic) {
              autoSubmitStartedRef.current = false;
            }
          }

          return;
        }

        if (!mountedRef.current) return;

        setResult({
          score: response.score,
          maxScore: response.maxScore,
          correctCount: response.correctCount,
          totalQuestions: response.totalQuestions,
        });

        setFinished(true);
        setMessage(response.message || "Quiz submitted successfully.");
      } catch {
        submittingRef.current = false;

        if (mountedRef.current) {
          setIsSubmitting(false);

          if (automatic) {
            autoSubmitStartedRef.current = false;
          }

          setMessage(
            "A connection error occurred. Please try submitting again."
          );
        }
      }
    },
    [attempt, finished, quiz, quizId, roomId]
  );

  function submitManually() {
    if (!quiz || !attempt || finished || submittingRef.current) return;

    const confirmed = window.confirm(
      "Are you sure you want to submit your quiz? You cannot change your answers after submission."
    );

    if (confirmed) {
      void sendAnswers(false);
    }
  }

  function selectAnswer(questionId: string, optionId: string) {
    if (deadlineReached || finished || submittingRef.current) return;

    const nextAnswers = {
      ...latestAnswersRef.current,
      [questionId]: optionId,
    };

    latestAnswersRef.current = nextAnswers;
    setAnswers(nextAnswers);
    void saveAnswers(nextAnswers);
  }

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

  useEffect(() => {
    if (
      !started ||
      !attempt ||
      !quiz ||
      finished ||
      remaining > 0 ||
      autoSubmitStartedRef.current ||
      submittingRef.current
    ) {
      return;
    }

    autoSubmitStartedRef.current = true;
    void sendAnswers(true);
  }, [started, attempt, quiz, finished, remaining, sendAnswers]);

  if (finished && result) {
    const percentage =
      result.maxScore > 0
        ? Math.round((result.score / result.maxScore) * 100)
        : 0;

    return (
      <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="bg-[#10233f] px-6 py-7 text-white">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-200">
            Assessment completed
          </p>
          <h3 className="mt-2 text-2xl font-bold">
            {quiz?.title || title}
          </h3>
          <p className="mt-2 text-sm text-slate-300">
            Your objective answers have been automatically marked.
          </p>
        </div>

        <div className="p-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Your score
              </p>
              <p className="mt-2 text-3xl font-bold text-[#10233f]">
                {result.score} / {result.maxScore}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Correct answers
              </p>
              <p className="mt-2 text-3xl font-bold text-[#10233f]">
                {result.correctCount} / {result.totalQuestions}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Percentage
              </p>
              <p className="mt-2 text-3xl font-bold text-[#10233f]">
                {percentage}%
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            Your submission has been recorded successfully.
          </div>
        </div>
      </section>
    );
  }

  if (!started) {
    return (
      <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="bg-[#10233f] px-6 py-6 text-white">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-200">
            Classroom assessment
          </p>
          <h3 className="mt-2 text-xl font-bold">{title}</h3>
          <p className="mt-2 text-sm text-slate-300">
            Review the assessment details before beginning.
          </p>
        </div>

        <div className="p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Duration
              </p>
              <p className="mt-2 text-xl font-bold text-[#10233f]">
                {durationMinutes} minutes
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Maximum score
              </p>
              <p className="mt-2 text-xl font-bold text-[#10233f]">
                {maxScore}
              </p>
            </div>
          </div>

          {message && (
            <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              {message}
            </p>
          )}

          <button
            type="button"
            onClick={startQuiz}
            disabled={isPending || !availableNow}
            className="mt-6 w-full rounded-xl bg-[#10233f] px-5 py-3.5 font-semibold text-white transition hover:bg-[#1b3a62] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {isPending
              ? "Opening assessment..."
              : availableNow
                ? "Begin assessment"
                : "Assessment not available"}
          </button>
        </div>
      </section>
    );
  }

  if (!quiz || !attempt) return null;

  return (
    <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="bg-[#10233f] px-5 py-6 text-white sm:px-7">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-200">
              Active assessment
            </p>
            <h3 className="mt-2 text-xl font-bold sm:text-2xl">
              {quiz.title}
            </h3>
            <p className="mt-2 text-sm text-slate-300">
              Read each question carefully and select your answer.
            </p>
          </div>

          <div
            className={`min-w-28 rounded-xl border px-4 py-3 text-center ${
              remaining <= 60
                ? "border-red-300/40 bg-red-500/15 text-red-200"
                : "border-white/15 bg-white/10 text-white"
            }`}
          >
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em]">
              Time remaining
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums">
              {timeLabel}
            </p>
          </div>
        </div>
      </div>

      <div className="border-b border-slate-200 bg-slate-50 px-5 py-4 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="font-medium text-slate-700">
            Questions answered:{" "}
            <span className="font-bold text-[#10233f]">
              {answeredCount} / {quiz.questions.length}
            </span>
          </p>
          <p className="text-slate-500">
            Maximum score: {quiz.maxScore}
          </p>
        </div>

        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-[#b28a43] transition-all"
            style={{
              width: `${
                quiz.questions.length
                  ? (answeredCount / quiz.questions.length) * 100
                  : 0
              }%`,
            }}
          />
        </div>
      </div>

      <div className="p-5 sm:p-7">
        {quiz.instructions && (
          <div className="mb-6 rounded-xl border border-blue-100 bg-blue-50 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-900">
              Instructions
            </p>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
              {quiz.instructions}
            </p>
          </div>
        )}

        <div className="space-y-6">
          {quiz.questions.map((question, index) => (
            <article
              key={question.id}
              className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#10233f] text-sm font-bold text-white">
                  {index + 1}
                </span>
                <h4 className="pt-1 text-base font-semibold leading-7 text-slate-900">
                  {question.question}
                </h4>
              </div>

              <div className="mt-5 space-y-3 pl-0 sm:pl-11">
                {question.options.map((option, optionIndex) => {
                  const selected = answers[question.id] === option.id;

                  return (
                    <label
                      key={option.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                        selected
                          ? "border-[#10233f] bg-blue-50"
                          : "border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50"
                      } ${
                        deadlineReached || isSubmitting
                          ? "cursor-not-allowed opacity-70"
                          : ""
                      }`}
                    >
                      <input
                        type="radio"
                        name={question.id}
                        value={option.id}
                        checked={selected}
                        disabled={
                          deadlineReached || finished || isSubmitting
                        }
                        onChange={() =>
                          selectAnswer(question.id, option.id)
                        }
                        className="mt-1 h-4 w-4 accent-[#10233f]"
                      />
                      <span className="flex-1 text-sm leading-6 text-slate-700">
                        <span className="mr-2 font-semibold text-[#10233f]">
                          {String.fromCharCode(65 + optionIndex)}.
                        </span>
                        {option.text}
                      </span>
                    </label>
                  );
                })}
              </div>
            </article>
          ))}
        </div>

        {deadlineReached && !finished && (
          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p className="font-semibold text-amber-900">
              Assessment time has expired
            </p>
            <p className="mt-1 text-sm leading-6 text-amber-800">
              Your saved answers are being submitted automatically. If the
              connection fails, use the retry button below.
            </p>
          </div>
        )}

        {message && !finished && (
          <p className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
            {message}
          </p>
        )}

        {deadlineReached ? (
          <button
            type="button"
            onClick={() => {
              autoSubmitStartedRef.current = true;
              void sendAnswers(true);
            }}
            disabled={isSubmitting}
            className="mt-7 w-full rounded-xl bg-[#10233f] px-5 py-4 font-semibold text-white transition hover:bg-[#1b3a62] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? "Submitting..." : "Retry submission"}
          </button>
        ) : (
          <button
            type="button"
            onClick={submitManually}
            disabled={isSubmitting || finished}
            className="mt-7 w-full rounded-xl bg-[#10233f] px-5 py-4 font-semibold text-white transition hover:bg-[#1b3a62] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? "Processing..." : "Submit assessment"}
          </button>
        )}

        <p className="mt-3 text-center text-xs leading-5 text-slate-500">
          Your selected answers are saved as you work. Once submitted, the
          assessment cannot be changed.
        </p>
      </div>
    </section>
  );
}
