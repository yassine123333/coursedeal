import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/server";

interface SourceRow {
  id: string;
  slug: string;
  name: string;
  base_url: string;
  access_status: string;
  sync_enabled: boolean;
  min_request_interval_ms: number;
  max_requests_per_run: number;
}

export default async function AdminSourcesPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("sources")
    .select("id, slug, name, base_url, access_status, sync_enabled, min_request_interval_ms, max_requests_per_run")
    .order("name");
  const sources = (data ?? []) as SourceRow[];

  return (
    <div>
      <h1 className="text-xl font-bold text-foreground">Sources</h1>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-max text-left text-sm">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th className="py-2 pr-4">Name</th>
              <th className="py-2 pr-4">Access status</th>
              <th className="py-2 pr-4">Sync enabled</th>
              <th className="py-2 pr-4">Rate limit</th>
            </tr>
          </thead>
          <tbody>
            {sources.map((source) => (
              <tr key={source.id} className="border-b border-border">
                <td className="py-2 pr-4">
                  <a href={source.base_url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                    {source.name}
                  </a>
                </td>
                <td className="py-2 pr-4">
                  <Badge variant={source.access_status === "authorized" ? "success" : "neutral"}>
                    {source.access_status}
                  </Badge>
                </td>
                <td className="py-2 pr-4">{source.sync_enabled ? "Yes" : "No"}</td>
                <td className="py-2 pr-4 text-muted-foreground">
                  {source.min_request_interval_ms}ms / {source.max_requests_per_run} per run
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
