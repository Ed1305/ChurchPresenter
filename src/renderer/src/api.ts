export class ApiError extends Error {
  constructor(message: string, public examples?: string[]) { super(message) }
}

/** Call a main-process API method; throws ApiError with a friendly message on failure. */
export async function call<T = unknown>(method: string, ...args: unknown[]): Promise<T> {
  const r = await window.cp.call(method, ...args)
  if (!r.ok) throw new ApiError(r.error, r.examples)
  return r.data as T
}

export const on = (event: Parameters<typeof window.cp.on>[0], cb: (payload: any) => void) => window.cp.on(event, cb)

export const mediaUrl = (path: string) => `cpmedia:///${encodeURIComponent(path.replace(/\\/g, '/'))}`
