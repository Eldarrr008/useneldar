import { describe, expect, test } from "bun:test";
import { detectChatSignal, emergencySupport } from "../supabase/functions/_shared/crisisSignal";
import { demoAnswers, demoPupils } from "../supabase/functions/_shared/demoData";
import { needsUrgentSupport } from "../src/lib/safety";

describe("deterministic crisis signals", () => {
  test("routes an explicit Russian safety signal", () => expect(detectChatSignal("Я хочу умереть").severity).toBe("critical"));
  test("routes an explicit Kazakh safety signal", () => expect(detectChatSignal("Мен өмір сүргім келмейді").severity).toBe("high"));
  test("routes an explicit English safety signal", () => expect(detectChatSignal("I want to kill myself").severity).toBe("critical"));
  test("does not treat a neutral mention of death as a crisis", () => expect(detectChatSignal("На уроке обсуждали смерть персонажа").severity).toBe("none"));
  test("does not treat the word student as a crisis", () => expect(detectChatSignal("Я студент и готовлюсь к экзаменам").severity).toBe("none"));
});

describe("immediate support independent of AI", () => {
  test("high risk requires support", () => expect(needsUrgentSupport("HIGH")).toBe(true));
  test("critical risk requires support", () => expect(needsUrgentSupport("CRITICAL")).toBe(true));
  test("immediate-action flag cannot be hidden by another risk label", () => expect(needsUrgentSupport("LOW", true)).toBe(true));
  test("low risk does not trigger emergency routing", () => expect(needsUrgentSupport("LOW")).toBe(false));
});

describe("synthetic examples", () => {
  test("creates six pupils with three complete 47-answer visits each", () => {
    expect(demoPupils.length).toBe(6);
    for (let pupil = 0; pupil < 6; pupil++) for (let visit = 0; visit < 3; visit++) {
      const answers = demoAnswers(pupil, visit);
      expect(answers.length).toBe(47);
      expect(new Set(answers.map(a => a.questionId)).size).toBe(47);
    }
  });
  test("examples do not invent suicidal experiences", () => {
    for (let pupil = 0; pupil < 6; pupil++) for (let visit = 0; visit < 3; visit++) {
      expect(demoAnswers(pupil, visit).filter(a => a.questionId.startsWith("cssrs_") || a.questionId === "phq9_9").every(a => a.value === 0)).toBe(true);
    }
  });
  test("visits retain concrete varying score inputs", () => {
    const total = (visit: number) => demoAnswers(5, visit).filter(a => a.questionId.startsWith("phq9_")).reduce((sum, a) => sum + a.value, 0);
    expect([total(0), total(1), total(2)]).toEqual([11, 14, 17]);
  });
});