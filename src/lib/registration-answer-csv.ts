export type CsvRegistrationQuestion = {
  id: string;
  label: string;
  position: number;
  eventName?: string;
};

export function formatRegistrationAnswerForCsv(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map((item) => formatRegistrationAnswerForCsv(item)).filter(Boolean).join("; ");
  return JSON.stringify(value) ?? "";
}

export function registrationQuestionCsvHeaders(
  questions: CsvRegistrationQuestion[],
  disambiguateByEvent: boolean,
) {
  const labelCounts = questions.reduce((counts, question) => {
    counts.set(question.label, (counts.get(question.label) ?? 0) + 1);
    return counts;
  }, new Map<string, number>());

  return questions.map((question) => (
    disambiguateByEvent
      && labelCounts.get(question.label)! > 1
      && question.eventName
      ? `${question.label} (${question.eventName})`
      : question.label
  ));
}
