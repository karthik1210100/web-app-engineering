export type FieldError = { field?: string; detail: string };

export const json = (data: unknown, status = 200) => Response.json(data, { status });

export const fail = (status: number, errors: FieldError[]) => Response.json({ errors }, { status });

/** The parsed JSON body, or undefined when it isn't valid JSON. */
export async function readBody(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return undefined;
  }
}
