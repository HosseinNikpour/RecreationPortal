"use client";

// Track API requests globally so every CRUD screen gets the same loading feedback.
if (typeof window !== "undefined") {
  const w = window as Window & { __recreationFetchPatched?: boolean; __recreationPendingRequests?: number };
  if (!w.__recreationFetchPatched) {
    w.__recreationFetchPatched = true;
    w.__recreationPendingRequests = 0;
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const isApi = rawUrl.startsWith("/api/") || (rawUrl.startsWith(window.location.origin) && new URL(rawUrl).pathname.startsWith("/api/"));
      if (!isApi) return originalFetch(input, init);
      const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
      w.__recreationPendingRequests = (w.__recreationPendingRequests || 0) + 1;
      window.dispatchEvent(new CustomEvent("recreation:loading", { detail: { active: true, message: method === "GET" ? "در حال دریافت اطلاعات..." : method === "DELETE" ? "در حال حذف اطلاعات..." : "در حال ذخیره اطلاعات..." } }));
      try {
        const response = await originalFetch(input, init);
        try { await response.clone().arrayBuffer(); } catch { /* Keep the original response usable. */ }
        return response;
      } finally {
        w.__recreationPendingRequests = Math.max(0, (w.__recreationPendingRequests || 1) - 1);
        window.dispatchEvent(new CustomEvent("recreation:loading", { detail: { active: (w.__recreationPendingRequests || 0) > 0, message: "در حال انجام عملیات..." } }));
      }
    };
  }
}
