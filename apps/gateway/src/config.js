function numberEnv(name, fallback) {
  const value = process.env[name];
  if (!value) {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function buildConfig() {
  return {
    port: numberEnv("PORT", 8080),
    databaseUrl: process.env.DATABASE_URL,
    redisUrl: process.env.REDIS_URL || "redis://localhost:6379",
    engineBaseUrl: process.env.ENGINE_BASE_URL || "https://engine.chadbox.qzz.io",
    engineExecutionsPath: process.env.ENGINE_EXECUTIONS_PATH || "/api/v1/execution",
    requestBodyLimitBytes: numberEnv("REQUEST_BODY_LIMIT_BYTES", 256 * 1024),
    maxFiles: numberEnv("MAX_FILES", 16),
    maxPayloadBytes: numberEnv("MAX_PAYLOAD_BYTES", 128 * 1024),
    rateLimitPerMinute: numberEnv("RATE_LIMIT_PER_MINUTE", 120),
    concurrencyLimit: numberEnv("CONCURRENCY_LIMIT", 16),
    idempotencyTtlSeconds: numberEnv("IDEMPOTENCY_TTL_SECONDS", 60),
    eventStreamKey: process.env.EVENT_STREAM_KEY || "execution_events",
    engineTimeoutMs: numberEnv("ENGINE_TIMEOUT_MS", 7000)
  };
}

module.exports = { buildConfig };
