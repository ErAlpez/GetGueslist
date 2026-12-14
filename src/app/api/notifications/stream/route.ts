export function GET() {
  // Stop EventSource reconnects in tabs still running an older deployment.
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "private, no-store" },
  });
}
