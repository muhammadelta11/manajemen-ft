import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });

  const userId = session.user.id;
  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream({
    start(controller) {
      let poll: ReturnType<typeof setInterval> | null = null;
      let heartbeat: ReturnType<typeof setInterval> | null = null;

      const safeClose = () => {
        if (closed) return;
        closed = true;
        if (poll) clearInterval(poll);
        if (heartbeat) clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          /* sudah ditutup / koneksi putus */
        }
      };

      const send = (event: string, data: unknown) => {
        if (closed || request.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          safeClose();
        }
      };

      const tick = async () => {
        if (closed || request.signal.aborted) return;
        try {
          const admin = createAdminClient();
          const { count } = await admin
            .from("notifications")
            .select("id", { count: "exact", head: true })
            .eq("user_id", userId)
            .is("read_at", null);
          const { data: latest } = await admin
            .from("notifications")
            .select("id, judul, created_at")
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          send("notifications", {
            unread: count ?? 0,
            latestId: latest?.id ?? null,
            latestTitle: latest?.judul ?? null,
            latestAt: latest?.created_at ?? null,
          });
        } catch {
          send("error", { message: "poll_failed" });
        }
      };

      send("connected", { ok: true });
      void tick();

      poll = setInterval(() => void tick(), 8000);
      heartbeat = setInterval(() => {
        if (closed || request.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          safeClose();
        }
      }, 15000);

      request.signal.addEventListener("abort", safeClose);
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
