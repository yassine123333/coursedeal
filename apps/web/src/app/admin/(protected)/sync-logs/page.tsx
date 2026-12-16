import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

interface SyncLogRow {
  id: string;
  trigger: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  items_seen: number;
  items_inserted: number;
  items_updated: number;
  error_count: number;
  sources: { name: string } | null;
}

const STATUS_VARIANT = {
  running: "brand",
  succeeded: "success",
  partial: "warning",
  failed: "warning",
} as const;

export default async function AdminSyncLogsPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("synchronization_logs")
    .select("id, trigger, status, started_at, finished_at, items_seen, items_inserted, items_updated, error_count, sources(name)")
    .order("started_at", { ascending: false })
    .limit(100);
  const logs = (data ?? []) as unknown as SyncLogRow[];

  return (
    <div>
      <h1 className="text-xl font-bold text-foreground">Synchronization logs</h1>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-max text-left text-sm">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th className="py-2 pr-4">Source</th>
              <th className="py-2 pr-4">Trigger</th>
              <th className="py-2 pr-4">Status</th>
              <th className="py-2 pr-4">Started</th>
              <th className="py-2 pr-4">Seen / inserted / updated</th>
              <th className="py-2 pr-4">Errors</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id} className="border-b border-border">
                <td className="py-2 pr-4">{log.sources?.name ?? "—"}</td>
                <td className="py-2 pr-4">{log.trigger}</td>
                <td className="py-2 pr-4">
                  <Badge variant={STATUS_VARIANT[log.status as keyof typeof STATUS_VARIANT] ?? "neutral"}>
                    {log.status}
                  </Badge>
                </td>
                <td className="py-2 pr-4 text-muted-foreground">{formatDate(log.started_at)}</td>
                <td className="py-2 pr-4 text-muted-foreground">
                  {log.items_seen} / {log.items_inserted} / {log.items_updated}
                </td>
                <td className="py-2 pr-4 text-muted-foreground">{log.error_count}</td>
              </tr>
            ))}
            {logs.length === 0 && (
              <tr>
                <td colSpan={6} className="py-4 text-muted-foreground">
                  No sync runs yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
