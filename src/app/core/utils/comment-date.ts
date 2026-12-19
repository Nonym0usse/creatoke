/** Les commentaires sont enregistrés avec une date « 19-12-2026 14:05 » (0 si elle est illisible) */
export const parseCommentDate = (value: unknown): number => {
  const m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(
    String(value ?? '').trim()
  );
  return m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0)).getTime() : 0;
};
