import { expect, mock, test } from "bun:test";
import { z } from "zod";

let handler: ((request: Request) => Promise<Response>) | undefined;
const operations: string[] = [];
mock.module("https://deno.land/std@0.168.0/http/server.ts", () => ({ serve: (fn: typeof handler) => { handler = fn; } }));
mock.module("npm:zod@3", () => ({ z }));
mock.module("npm:@supabase/supabase-js@2/cors", () => ({ corsHeaders: {} }));
mock.module("npm:@supabase/supabase-js@2", () => ({ createClient: () => ({
  auth: { getUser: async () => ({ data: { user: { id: "test-pupil" } } }) },
  rpc: async (name: string) => {
    operations.push(name);
    return { data: name === "has_role" ? true : { conversationId: "saved-conversation", messageId: "saved-message", specialistNotified: true } };
  },
  from: () => ({ select: () => ({ eq: () => ({
    maybeSingle: async () => ({ data: null }),
    order: () => ({ limit: async () => ({ data: [{ content: "I want to kill myself", is_ai: false }] }) }),
  }) }) }),
}) }));
mock.module("npm:@lovable.dev/ai-gateway@0.1.21", () => ({ streamChatCompletion: async () => {
  operations.push("ai-request");
  throw new Error("Simulated gateway failure");
} }));
Object.assign(globalThis, { Deno: { env: { get: () => "test-configuration" } } });
await import("../supabase/functions/chat-ai/index");

test("AI failure returns saved crisis status and direct help after persistence", async () => {
  if (!handler) throw new Error("Chat handler was not registered");
  const response = await handler(new Request("http://localhost/chat", {
    method: "POST", headers: { Authorization: "Bearer test-token", "Content-Type": "application/json" },
    body: JSON.stringify({ message: "I want to kill myself", requestId: "95c42398-e3b9-43bc-8f6e-71d01b9eaf89", language: "en" }),
  }));
  const result = await response.json();
  expect(response.status).toBe(200);
  expect(result.aiUnavailable).toBe(true);
  expect(result.crisisDetected).toBe(true);
  expect(result.messageId).toBe("saved-message");
  expect(result.specialistNotified).toBe(true);
  expect(operations.indexOf("persist_chat_safety")).toBeLessThan(operations.indexOf("ai-request"));
  expect(result.response).toContain("112");
  expect(result.response).toContain("111");
});