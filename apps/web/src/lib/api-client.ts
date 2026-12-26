export interface ApiErrorPayload {
  error?: {
    code: string;
    message: string;
    request_id?: string;
    details?: Array<{ field: string; message: string }>;
  };
  detail?: string;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (!isFormData && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    let msg = `İstek başarısız oldu (${res.status})`;
    try {
      const data = (await res.json()) as ApiErrorPayload;
      if (data.error?.message) msg = data.error.message;
      else if (data.detail) msg = data.detail;
    } catch {
      // ignore json parse failure
    }
    throw new Error(msg);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  preferred_currency: "TRY" | "USD" | "EUR";
  timezone: string;
  ai_processing_consent: boolean;
  created_at: string;
}
