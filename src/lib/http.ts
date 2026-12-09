export const json = (data: unknown, status = 200) =>
  Response.json(data, { status });

export const badRequest = (message: string) => json({ error: message }, 400);
export const notFound = (message = "No encontrado") => json({ error: message }, 404);

export async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}
