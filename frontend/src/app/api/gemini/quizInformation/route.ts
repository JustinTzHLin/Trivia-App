// Gemini response for Quizzes
import { NextResponse } from "next/server";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import he from "he";

const GeminiApiKey = process.env.GEMINI_API_KEY;
if (typeof GeminiApiKey === "undefined")
  throw new Error("GEMINI_API_KEY is undefined");
const ai = new GoogleGenAI({ apiKey: GeminiApiKey });

type QuizQuestion = {
  question: string;
  correct_answer: string;
  incorrect_answers: string[];
};

type QuizExplanation = {
  correctAnswer: string;
  incorrectAnswers: string[];
};

const isQuizQuestion = (value: unknown): value is QuizQuestion => {
  if (!value || typeof value !== "object") return false;
  const quiz = value as Record<string, unknown>;
  return (
    typeof quiz.question === "string" &&
    quiz.question.trim().length > 0 &&
    typeof quiz.correct_answer === "string" &&
    quiz.correct_answer.trim().length > 0 &&
    Array.isArray(quiz.incorrect_answers) &&
    quiz.incorrect_answers.length > 0 &&
    quiz.incorrect_answers.every((answer) => typeof answer === "string")
  );
};

const isQuizExplanation = (
  value: unknown,
  incorrectCount: number
): value is QuizExplanation => {
  if (!value || typeof value !== "object") return false;
  const explanation = value as Record<string, unknown>;
  return (
    typeof explanation.correctAnswer === "string" &&
    explanation.correctAnswer.trim().length > 0 &&
    Array.isArray(explanation.incorrectAnswers) &&
    explanation.incorrectAnswers.length === incorrectCount &&
    explanation.incorrectAnswers.every(
      (answer) => typeof answer === "string" && answer.trim().length > 0
    )
  );
};

export async function POST(req: Request) {
  try {
    const quizObject = (await req.json()).quizObject;
    if (!isQuizQuestion(quizObject)) {
      return NextResponse.json(
        {
          message: {
            error: "Invalid quizObject in request body.",
          },
          status: 400,
        },
        { status: 400 }
      );
    }

    const question = he.decode(quizObject.question);
    const correctAnswer = he.decode(quizObject.correct_answer);
    const incorrectAnswers = quizObject.incorrect_answers.map((answer) =>
      he.decode(answer)
    );

    const prompt = `You are explaining a quiz question to a learner.
Question: ${question}
Correct answer: ${correctAnswer}
Incorrect answers, in order: ${JSON.stringify(incorrectAnswers)}

Write a short explanation of why the correct answer is right, then one short explanation for each incorrect answer in the same order. Explain why each incorrect option is wrong.`;

    const result = await ai.models.generateContent({
      model: "gemini-helium",
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseMimeType: "application/json",
        responseJsonSchema: {
          type: Type.OBJECT,
          properties: {
            correctAnswer: {
              type: Type.STRING,
              description:
                "A short explanation of the question and why the correct answer is right.",
            },
            incorrectAnswers: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                "One short explanation for each incorrect answer, in the same order as the provided incorrect answers.",
            },
          },
          required: ["correctAnswer", "incorrectAnswers"],
        },
      },
    });

    const explanation = JSON.parse(result.text ?? "");
    if (!isQuizExplanation(explanation, incorrectAnswers.length)) {
      throw new Error("Gemini returned an unexpected explanation payload.");
    }

    return NextResponse.json({
      correctAnswer: explanation.correctAnswer,
      incorrectAnswers: explanation.incorrectAnswers,
      status: 200,
    });
  } catch (err) {
    console.error(`geminiController.getQuizInformation: ERROR ${err}`);
    return NextResponse.json(
      {
        log: `geminiController.getQuizInformation: ERROR ${err}`,
        message: {
          error: "Error occurred in geminiController.getQuizInformation.",
        },
        status: 500,
      },
      { status: 500 }
    );
  }
}
