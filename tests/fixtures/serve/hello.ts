// A minimal server for the loadcheck --start tests: answers on $PORT until stopped.
Bun.serve({ port: Number(process.env.PORT), fetch: () => new Response("ok") });
