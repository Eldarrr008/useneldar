import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Users, Loader2 } from "lucide-react";

export function DemoClassroomButton({ onCreated }: { onCreated: () => void }) {
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();
  const navigate = useNavigate();
  const create = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("seed-test-classroom", { body: {} });
      if (error || !data?.classroomId) throw new Error("Не удалось создать тестовый класс");
      onCreated();
      toast({ title: "Тестовый класс готов", description: "6 вымышленных учеников, 18 ответов. Это не реальные исследовательские данные." });
      navigate(`/psychologist?classroom=${data.classroomId}`);
    } catch {
      toast({ variant: "destructive", title: "Не удалось подготовить пример", description: "Попробуйте снова — уже созданные примеры сохранятся." });
    } finally { setLoading(false); }
  };
  return <Button variant="outline" onClick={create} disabled={loading}>{loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Users className="mr-2 h-4 w-4" />}Тестовый класс для графиков</Button>;
}