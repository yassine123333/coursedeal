import { markContactMessageRead } from "@/app/admin/(protected)/actions";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { ContactMessageRow } from "@/lib/supabase/types";

export default async function AdminContactMessagesPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("contact_messages").select("*").order("created_at", { ascending: false });
  const messages = (data ?? []) as ContactMessageRow[];

  return (
    <div>
      <h1 className="text-xl font-bold text-foreground">Contact messages</h1>

      <ul className="mt-6 flex flex-col gap-4">
        {messages.length === 0 && <li className="text-sm text-muted-foreground">No messages yet.</li>}
        {messages.map((message) => (
          <li key={message.id} className="rounded-md border border-border p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-medium text-foreground">{message.name}</p>
                <p className="text-sm text-muted-foreground">
                  {message.email} · {formatDate(message.created_at)}
                </p>
              </div>
              {!message.read_at && <Badge variant="warning">Unread</Badge>}
            </div>
            <p className="mt-3 text-sm text-foreground">{message.message}</p>
            {!message.read_at && (
              <form action={markContactMessageRead} className="mt-3">
                <input type="hidden" name="id" value={message.id} />
                <button type="submit" className="text-xs font-medium text-brand hover:underline">
                  Mark as read
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
