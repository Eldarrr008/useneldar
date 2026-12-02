import { useState, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Card } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { Send, Loader2, AlertTriangle, Bot, User } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useTranslation } from "react-i18next";
import { SafetyNotice } from "@/components/SafetyNotice";
import { detectChatSignal } from "@/lib/safety";

interface Message {
  id: string;
  content: string;
  is_ai: boolean;
  created_at: string;
}

interface ChatInterfaceProps {
  userId: string;
}

export const ChatInterface = ({ userId }: ChatInterfaceProps) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [crisisWarning, setCrisisWarning] = useState(false);
  const [delivery, setDelivery] = useState<"available" | "unassigned" | "failed">("failed");
  const pending = useRef<{ content: string; id: string } | null>(null);
  const sending = useRef(false);
  const { t, i18n } = useTranslation();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (conversationId) {
      loadMessages();

      const channel = supabase
        .channel(`messages:${conversationId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "messages",
            filter: `conversation_id=eq.${conversationId}`,
          },
          (payload) => {
            setMessages((prev) => prev.some(m => m.id === payload.new.id) ? prev : [...prev, payload.new as Message]);
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [conversationId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const loadMessages = async (id = conversationId) => {
    if (!id) return;

    try {
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", id)
        .order("created_at", { ascending: true });

      if (error) throw error;
      setMessages(data || []);
    } catch (error) {
      console.error("Error loading messages:", error);
    }
  };

  const handleSend = async () => {
    if (!input.trim() || loading || sending.current) return;

    const userMessage = input.trim();
    sending.current = true;
    if (pending.current?.content !== userMessage) pending.current = { content: userMessage, id: crypto.randomUUID() };
    setInput("");
    setLoading(true);
    const localSignal = detectChatSignal(userMessage).severity !== "none";
    setCrisisWarning(localSignal);
    setDelivery("failed");

    try {
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session) {
        throw new Error("Not authenticated");
      }

      const response = await supabase.functions.invoke("chat-ai", {
        body: {
          conversationId,
          message: userMessage,
          requestId: pending.current?.id,
          language: i18n.resolvedLanguage?.split("-")[0] ?? "ru",
        },
      });

      if (response.error) {
        throw response.error;
      }

      const { conversationId: newConvId, crisisDetected, specialistNotified, aiUnavailable } = response.data;

      if (!conversationId && newConvId) {
        setConversationId(newConvId);
      }
      if (newConvId) await loadMessages(newConvId);
      pending.current = null;

      if (crisisDetected) {
        setCrisisWarning(true);
        setDelivery(specialistNotified ? "available" : "unassigned");
      }
      if (aiUnavailable) toast({ title: t("safety.aiUnavailable") });
    } catch {
      setInput(userMessage);
      toast({
        variant: "destructive",
        title: "Ошибка отправки",
        description: "Не удалось подтвердить сохранение сообщения. Попробуй снова.",
      });
    } finally {
      setLoading(false);
      sending.current = false;
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="flex min-h-[600px] flex-col bg-background">
      {/* Crisis Warning */}
      {crisisWarning && (
        <div className="m-4 mb-0"><SafetyNotice delivery={delivery} /></div>
      )}

      {/* Messages */}
      <ScrollArea className="flex-1 p-4">
        <div className="space-y-4">
          {messages.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center gap-4 py-12 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-accent/10">
                <Bot className="h-8 w-8 text-accent" />
              </div>
              <div className="space-y-2">
                <p className="text-lg font-medium">Служба психологической поддержки</p>
                <p className="text-sm text-muted-foreground max-w-md">
                  Здравствуйте. Я AI-ассистент психологической службы. Расскажите о том, 
                  что вас беспокоит.
                  {" "}{t("safety.privacy")}
                </p>
              </div>
            </div>
          )}
          {messages.map((message) => (
            <div
              key={message.id}
              className={`flex items-start gap-3 ${
                message.is_ai ? "justify-start" : "justify-end"
              }`}
            >
              {message.is_ai && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/10">
                  <Bot className="h-4 w-4 text-accent" />
                </div>
              )}
              <Card
                className={`max-w-[75%] px-4 py-3 shadow-sm ${
                  message.is_ai
                    ? "bg-muted border-muted"
                    : "bg-primary text-primary-foreground border-primary"
                }`}
              >
                <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.content}</p>
                <p className={`mt-2 text-xs ${message.is_ai ? "text-muted-foreground" : "text-primary-foreground/70"}`}>
                  {new Date(message.created_at).toLocaleTimeString("ru-RU", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
              </Card>
              {!message.is_ai && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
                  <User className="h-4 w-4 text-primary" />
                </div>
              )}
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>
      </ScrollArea>

      {/* Input */}
      <div className="border-t bg-card p-4">
        <div className="flex gap-3">
          <Input
            aria-label={t("chat.title")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder="Введите сообщение..."
            disabled={loading}
            className="flex-1 bg-background"
          />
          <Button aria-label={t("safety.send")} onClick={handleSend} disabled={loading || !input.trim()}>
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground text-center">
          {t("safety.privacy")}
        </p>
      </div>
    </div>
  );
};