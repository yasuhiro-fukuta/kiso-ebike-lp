// Test-environment check: is the site connected to Dolphin 2? Shows only yes/no, never the values.
export const dynamic = "force-dynamic";

export async function GET() {
  const url = process.env.D2_URL;
  const token = process.env.D2_API_TOKEN;
  let ping: string = "skipped";
  if (url && token) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, op: "ping" }),
        redirect: "follow",
        cache: "no-store",
      });
      const j = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      ping = j?.ok ? "ok" : `ng:${j?.error ?? res.status}`;
    } catch (e) {
      ping = `ng:${(e as Error).name}`;
    }
  }
  return Response.json({ hasUrl: !!url, hasToken: !!token, urlIsExec: !!url && url.trim().endsWith("/exec"), ping });
}
