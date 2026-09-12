/**
 * Real compatibility scoring — built directly against the frontend's
 * quiz-questions.ts. If that file changes (questions reordered, options
 * reworded, new questions added), QUIZ_QUESTIONS and WEIGHTS below need to
 * be updated together, since the weights are matched by exact option text.
 */

export type Dimension =
  | "curiosity"
  | "warmth"
  | "ambition"
  | "groundedness"
  | "adventurousness"
  | "presence"
  | "pace";

export const DIMENSIONS: Dimension[] = [
  "curiosity",
  "warmth",
  "ambition",
  "groundedness",
  "adventurousness",
  "presence",
  "pace",
];

// Source of truth, copied from the frontend's quiz-questions.ts — kept here
// so answers can be validated against real option text server-side.
export const QUIZ_QUESTIONS: { question: string; options: string[] }[] = [
  { question: "What are you most open to discovering?", options: ["A real friendship", "A lasting partnership", "Someone who surprises me", "A connection that grows slowly"] },
  { question: "What kind of support feels right?", options: ["A listening ear", "Practical help", "A nudge forward", "Time to think"] },
  { question: "What makes you feel most understood?", options: ["Being listened to closely", "Shared laughter", "Helpful actions", "Honest words"] },
  { question: "In a group, your natural role is...", options: ["The listener", "The connector", "The storyteller", "The calm anchor"] },
  { question: "Your best conversations tend to be...", options: ["Thoughtful and curious", "Light and playful", "Big-picture and bold", "Gentle and personal"] },
  { question: "A little disagreement is best handled by...", options: ["Talking it through kindly", "Taking a pause first", "Finding common ground", "Being direct but fair"] },
  { question: "Your ideal first evening feels like...", options: ["Deep one-on-one talks", "A lively group", "Somewhere quiet", "Trying something new"] },
  { question: "What quality earns your attention first?", options: ["Kindness", "Confidence", "Humour", "Curiosity"] },
  { question: "You feel most cared for when someone...", options: ["Remembers small details", "Makes time for you", "Encourages your goals", "Shows up when it matters"] },
  { question: "What helps you trust someone?", options: ["Consistency", "Honesty", "Emotional maturity", "Respect for boundaries"] },
];

// Each option contributes weighted points to 1–3 dimensions. Every
// dimension is purely additive (0+) — an option that signals "wants to
// take things slow" simply contributes nothing to `pace` rather than a
// negative number, so low pace is just "few pace points accumulated."
type Weights = Partial<Record<Dimension, number>>;

const WEIGHTS: Weights[][] = [
  // Q1: What are you most open to discovering?
  [
    { warmth: 3, groundedness: 1 },                    // A real friendship
    { pace: 3, ambition: 1, groundedness: 1 },          // A lasting partnership
    { curiosity: 2, adventurousness: 3 },               // Someone who surprises me
    { groundedness: 2, presence: 2 },                   // A connection that grows slowly
  ],
  // Q2: What kind of support feels right?
  [
    { warmth: 3, presence: 2 },                         // A listening ear
    { groundedness: 2, ambition: 2 },                   // Practical help
    { ambition: 3, adventurousness: 1 },                // A nudge forward
    { groundedness: 2, presence: 1 },                   // Time to think
  ],
  // Q3: What makes you feel most understood?
  [
    { warmth: 2, presence: 3 },                         // Being listened to closely
    { warmth: 2, adventurousness: 1 },                  // Shared laughter
    { groundedness: 2, ambition: 1 },                   // Helpful actions
    { groundedness: 2, ambition: 1 },                   // Honest words
  ],
  // Q4: In a group, your natural role is...
  [
    { warmth: 3, presence: 2 },                         // The listener
    { warmth: 2, curiosity: 1, adventurousness: 1 },    // The connector
    { adventurousness: 2, curiosity: 1, ambition: 1 },  // The storyteller
    { groundedness: 3, presence: 1 },                   // The calm anchor
  ],
  // Q5: Your best conversations tend to be...
  [
    { curiosity: 3, presence: 1 },                      // Thoughtful and curious
    { adventurousness: 2, warmth: 1 },                  // Light and playful
    { ambition: 3, curiosity: 1 },                      // Big-picture and bold
    { warmth: 3, presence: 1 },                         // Gentle and personal
  ],
  // Q6: A little disagreement is best handled by...
  [
    { warmth: 3, groundedness: 1 },                     // Talking it through kindly
    { groundedness: 3, presence: 1 },                   // Taking a pause first
    { warmth: 2, groundedness: 1, ambition: 1 },        // Finding common ground
    { ambition: 2, pace: 2 },                           // Being direct but fair
  ],
  // Q7: Your ideal first evening feels like...
  [
    { presence: 3, warmth: 1 },                         // Deep one-on-one talks
    { adventurousness: 2, warmth: 1 },                  // A lively group
    { groundedness: 2, presence: 1 },                   // Somewhere quiet
    { adventurousness: 3, curiosity: 2 },               // Trying something new
  ],
  // Q8: What quality earns your attention first?
  [
    { warmth: 3 },                                      // Kindness
    { ambition: 3, pace: 1 },                           // Confidence
    { adventurousness: 2, warmth: 1 },                  // Humour
    { curiosity: 3 },                                   // Curiosity
  ],
  // Q9: You feel most cared for when someone...
  [
    { presence: 3, warmth: 1 },                         // Remembers small details
    { presence: 2, warmth: 2 },                         // Makes time for you
    { ambition: 3, warmth: 1 },                         // Encourages your goals
    { groundedness: 2, warmth: 1, pace: 1 },            // Shows up when it matters
  ],
  // Q10: What helps you trust someone?
  [
    { groundedness: 3 },                                // Consistency
    { groundedness: 2, pace: 1 },                       // Honesty
    { groundedness: 2, presence: 1 },                   // Emotional maturity
    { groundedness: 2, warmth: 1 },                     // Respect for boundaries
  ],
];

// The max any user could score on each dimension, given this exact
// question set — computed once so scores can be normalized to 0-100
// fairly, since some dimensions (pace, in particular) have far fewer
// points available across these 10 questions than others like warmth.
const MAX_PER_DIMENSION: Record<Dimension, number> = DIMENSIONS.reduce((acc, dim) => {
  acc[dim] = WEIGHTS.reduce((sum, questionOptions) => {
    const maxForQuestion = Math.max(...questionOptions.map((w) => w[dim] ?? 0));
    return sum + maxForQuestion;
  }, 0);
  return acc;
}, {} as Record<Dimension, number>);

const HEADLINES: Record<Dimension, string> = {
  curiosity: "You lead with calm curiosity.",
  warmth: "You lead with quiet warmth.",
  ambition: "You lead with quiet ambition.",
  groundedness: "You lead with steady groundedness.",
  adventurousness: "You lead with adventurous energy.",
  presence: "You lead with real presence.",
  pace: "You lead with clear intention.",
};

const TAG_LABELS: Record<Dimension, string> = {
  curiosity: "Curious",
  warmth: "Kind",
  ambition: "Ambitious",
  groundedness: "Grounded",
  adventurousness: "Adventurous",
  presence: "Present",
  pace: "Intentional",
};

/**
 * `answers` maps question index ("0".."9") to the exact option text the
 * person picked — matching one of QUIZ_QUESTIONS[i].options verbatim.
 * Throws if an answer doesn't match, rather than silently ignoring it.
 */
export function scoreQuiz(answers: Record<string, string>): Record<Dimension, number> {
  const raw: Record<Dimension, number> = DIMENSIONS.reduce(
    (acc, dim) => ({ ...acc, [dim]: 0 }),
    {} as Record<Dimension, number>
  );

  QUIZ_QUESTIONS.forEach((question, index) => {
    const answer = answers[String(index)];
    if (answer === undefined) return; // allow partial submissions; unanswered questions just contribute nothing

    const optionIndex = question.options.indexOf(answer);
    if (optionIndex === -1) {
      throw new Error(`"${answer}" isn't a valid option for question ${index + 1}.`);
    }

    const weights = WEIGHTS[index][optionIndex];
    for (const [dim, points] of Object.entries(weights)) {
      raw[dim as Dimension] += points as number;
    }
  });

  const normalized = DIMENSIONS.reduce((acc, dim) => {
    const max = MAX_PER_DIMENSION[dim];
    acc[dim] = max > 0 ? Math.round((raw[dim] / max) * 100) : 0;
    return acc;
  }, {} as Record<Dimension, number>);

  return normalized;
}

export function deriveHeadlineAndTags(scores: Record<Dimension, number>): {
  headline: string;
  tags: string[];
} {
  const ranked = DIMENSIONS.slice().sort((a, b) => scores[b] - scores[a]);
  const topDimension = ranked[0] ?? "curiosity";

  return {
    headline: HEADLINES[topDimension],
    tags: ranked.slice(0, 3).map((dim) => TAG_LABELS[dim]),
  };
}
