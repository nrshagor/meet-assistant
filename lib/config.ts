const num = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const config = {
  paidTier: process.env.GEMINI_TIER === "paid",
  models: (process.env.GEMINI_MODELS || "gemini-3.5-flash-lite,gemini-3.1-flash-lite")
    .split(",").map((s) => s.trim()).filter(Boolean),
  dailyLimit: num("GEMINI_DAILY_LIMIT", 480),
  // 90 min is about 173K tokens, below the free limit of 250K tokens per minute.
  chunkMinutes: num("CHUNK_MINUTES", 90),
  rateLimitWaitSeconds: num("RATE_LIMIT_WAIT_SECONDS", 65),
  keepHours: num("KEEP_HOURS", 24),
  maxUploadMb: num("MAX_UPLOAD_MB", 500),
  maxMinutes: num("MAX_MINUTES", 240),
  uploadsPerIp: num("UPLOADS_PER_IP_PER_DAY", 5),
  maxQueue: num("MAX_QUEUE", 40),
  uploadDir: process.env.UPLOAD_DIR || "data/uploads",
};
