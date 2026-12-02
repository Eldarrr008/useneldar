// Synthetic examples only: these are not pupil observations or model-training labels.
export const demoPupils = [
  { name: "[ТЕСТ] Ученик 01", phq: [2, 4, 3], gad: [1, 3, 2], pss: [8, 10, 9], mbi: [10, 12, 11] },
  { name: "[ТЕСТ] Ученик 02", phq: [15, 12, 10], gad: [12, 9, 8], pss: [24, 20, 18], mbi: [38, 32, 26] },
  { name: "[ТЕСТ] Ученик 03", phq: [6, 9, 12], gad: [5, 8, 11], pss: [12, 18, 22], mbi: [15, 21, 29] },
  { name: "[ТЕСТ] Ученик 04", phq: [18, 16, 14], gad: [16, 14, 12], pss: [28, 25, 23], mbi: [40, 36, 30] },
  { name: "[ТЕСТ] Ученик 05", phq: [8, 6, 4], gad: [7, 5, 3], pss: [18, 14, 10], mbi: [23, 18, 12] },
  { name: "[ТЕСТ] Ученик 06", phq: [11, 14, 17], gad: [10, 13, 16], pss: [18, 23, 29], mbi: [24, 32, 42] },
];

function distribute(prefix: string, count: number, total: number, maximum: number) {
  let remaining = total;
  return Array.from({ length: count }, (_, index) => {
    const value = Math.min(maximum, Math.ceil(remaining / (count - index)));
    remaining -= value;
    return { questionId: `${prefix}${index + 1}`, value };
  });
}

export function demoAnswers(pupilIndex: number, visitIndex: number) {
  const pupil = demoPupils[pupilIndex];
  if (!pupil || visitIndex < 0 || visitIndex > 2) throw new Error("Invalid demo visit");
  const burnoutIds = [
    ...Array.from({ length: 5 }, (_, i) => `mbi_ex${i + 1}`),
    ...Array.from({ length: 4 }, (_, i) => `mbi_cy${i + 1}`),
    ...Array.from({ length: 6 }, (_, i) => `mbi_ef${i + 1}`),
  ];
  return [
    ...distribute("phq9_", 8, pupil.phq[visitIndex], 3),
    { questionId: "phq9_9", value: 0 },
    ...distribute("gad7_", 7, pupil.gad[visitIndex], 3),
    ...distribute("pss_", 10, pupil.pss[visitIndex], 4),
    ...distribute("mbi_", 15, pupil.mbi[visitIndex], 6).map((a, i) => ({ ...a, questionId: burnoutIds[i] })),
    ...Array.from({ length: 6 }, (_, i) => ({ questionId: `cssrs_${i + 1}`, value: 0 })),
  ];
}