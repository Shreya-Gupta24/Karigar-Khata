import type { ApiResponse } from "@/types/contracts";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export async function apiFetch<T>(
  path: string,
  token: string | null,
  init: RequestInit = {}
): Promise<ApiResponse<T>> {
  const headers = new Headers(init.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  const text = await res.text();
  if (!text) {
    return {
      data: null as unknown as never,
      error: res.ok ? "Empty server response" : `Request failed (${res.status})`,
    };
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {
      data: null,
      error: `Server returned non-JSON response (${res.status})`,
    };
  }

  if ("error" in parsed || "data" in parsed) {
    const errVal =
      typeof parsed.error === "string"
        ? parsed.error
        : typeof parsed.detail === "string"
          ? parsed.detail
          : null;
    if (errVal !== null) {
      return { data: null, error: errVal };
    }
    return parsed as ApiResponse<T>;
  }

  if (typeof parsed.detail === "string") {
    return { data: null, error: parsed.detail };
  }

  if (!res.ok) {
    return { data: null, error: `Request failed (${res.status})` };
  }

  return { data: parsed as T, error: null };
}
