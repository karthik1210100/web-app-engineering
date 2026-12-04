class AppError extends Error { status = 400; }
class HttpError extends Error { status = 400; }
Bun.serve({
  fetch: () => new Response("ok"),
  error(error: AppError) {
    return Response.json({ errors: [{ detail: error.message }] }, { status: 500 });
  },
});
export const handler = (err: HttpError, req: any, res: any, next: any) => {
  res.status(500).json({ error: err.message });
};
