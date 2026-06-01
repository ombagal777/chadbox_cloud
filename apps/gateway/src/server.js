const crypto = require("node:crypto");
const { randomUUID } = require("node:crypto");
const Fastify = require("fastify");
const Redis = require("ioredis");
const { Pool } = require("pg");
const { ExecutionRequestSchema, calculatePayloadBytes } = require("@chadbox-cloud/shared");
const { buildConfig } = require("./config");

function hashApiKey(value) {
  const secret = process.env.API_KEY_HASH_SECRET || "change-me";
  return crypto.scryptSync(value, secret, 64).toString("hex");
}

function parseBearer(authorizationHeader) {
  if (!authorizationHeader) {
    return null;
  }
  const [scheme, token] = authorizationHeader.split(" ");
  if (!scheme || !token || scheme.toLowerCase() !== "bearer") {
    return null;
  }
  return token.trim();
}

function safeJsonParse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function buildCachedResponse(statusCode, headers, body) {
  return JSON.stringify({ statusCode, headers, body });
}

function createServer(overrides = {}) {
  const config = overrides.config || buildConfig();
  const redis = overrides.redis || new Redis(config.redisUrl);
  const db = overrides.db || new Pool({ connectionString: config.databaseUrl });
  const fetchImpl = overrides.fetchImpl || fetch;
  const app = Fastify({
    logger: overrides.logger || {
      level: process.env.LOG_LEVEL || "info"
    },
    bodyLimit: config.requestBodyLimitBytes
  });

  if (typeof redis.on === "function") {
    redis.on("error", (error) => {
      app.log.error({ error }, "redis client error");
    });
  }

  app.addHook("onRequest", async (request, reply) => {
    const requestId = request.headers["x-request-id"] || randomUUID();
    request.requestId = String(requestId);
    reply.header("x-request-id", request.requestId);
  });

  async function releaseConcurrency(request) {
    if (!request.concurrentRedisKey || request.concurrencyReleased) {
      return;
    }
    request.concurrencyReleased = true;
    await redis.decr(request.concurrentRedisKey);
  }

  app.addHook("onResponse", async (request) => {
    await releaseConcurrency(request);
  });

  app.addHook("onError", async (request) => {
    await releaseConcurrency(request);
  });

  app.get("/health", async () => ({ status: "ok" }));

  app.post("/v1/executions", async (request, reply) => {
    const apiKeyRaw = parseBearer(request.headers.authorization);
    if (!apiKeyRaw) {
      return reply.code(401).send({ error: { code: "unauthorized", message: "Missing bearer API key", request_id: request.requestId } });
    }

    const parsed = ExecutionRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: { code: "invalid_request", message: "Request validation failed", details: parsed.error.flatten(), request_id: request.requestId } });
    }

    if (parsed.data.files.length > config.maxFiles) {
      return reply.code(400).send({ error: { code: "too_many_files", message: `Max ${config.maxFiles} files allowed`, request_id: request.requestId } });
    }

    const payloadBytes = calculatePayloadBytes(parsed.data);
    if (payloadBytes > config.maxPayloadBytes) {
      return reply.code(413).send({ error: { code: "payload_too_large", message: `Payload exceeds ${config.maxPayloadBytes} bytes`, request_id: request.requestId } });
    }

    const apiKeyHash = hashApiKey(apiKeyRaw);
    const keyResult = await db.query(
      `SELECT ak.id, ak.project_id, p.disabled AS project_disabled
       FROM api_keys ak
       JOIN projects p ON p.id = ak.project_id
       WHERE ak.key_hash = $1 AND ak.revoked_at IS NULL AND ak.disabled = FALSE`,
      [apiKeyHash]
    );

    if (!keyResult.rows[0] || keyResult.rows[0].project_disabled) {
      return reply.code(401).send({ error: { code: "unauthorized", message: "Invalid API key", request_id: request.requestId } });
    }

    const keyRecord = keyResult.rows[0];
    await db.query("UPDATE api_keys SET last_used_at = NOW() WHERE id = $1", [keyRecord.id]);

    const minuteBucket = Math.floor(Date.now() / 60000);
    const rateRedisKey = `rate:${keyRecord.project_id}:${minuteBucket}`;
    const currentRate = await redis.incr(rateRedisKey);
    if (currentRate === 1) {
      await redis.expire(rateRedisKey, 65);
    }
    if (currentRate > config.rateLimitPerMinute) {
      return reply.code(429).send({ error: { code: "rate_limited", message: "Rate limit exceeded", request_id: request.requestId } });
    }

    const concurrencyRedisKey = `concurrency:${keyRecord.project_id}`;
    request.concurrentRedisKey = concurrencyRedisKey;
    const currentConcurrency = await redis.incr(concurrencyRedisKey);
    if (currentConcurrency === 1) {
      await redis.expire(concurrencyRedisKey, 30);
    }
    if (currentConcurrency > config.concurrencyLimit) {
      await releaseConcurrency(request);
      return reply.code(429).send({ error: { code: "concurrency_limited", message: "Concurrency limit exceeded", request_id: request.requestId } });
    }

    const idempotencyKey = request.headers["idempotency-key"] ? String(request.headers["idempotency-key"]) : null;
    const idempotencyRedisKey = idempotencyKey ? `idem:${keyRecord.project_id}:${idempotencyKey}` : null;

    if (idempotencyRedisKey) {
      const cachedRaw = await redis.get(idempotencyRedisKey);
      if (cachedRaw) {
        const cached = safeJsonParse(cachedRaw);
        if (cached && typeof cached === "object") {
          if (cached.headers && cached.headers["content-type"]) {
            reply.header("content-type", cached.headers["content-type"]);
          }
          return reply.code(cached.statusCode).send(cached.body);
        }
      }
    }

    let engineResponse;
    try {
      engineResponse = await fetchImpl(`${config.engineBaseUrl}${config.engineExecutionsPath}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-request-id": request.requestId
        },
        body: JSON.stringify(parsed.data),
        signal: AbortSignal.timeout(config.engineTimeoutMs)
      });
    } catch (error) {
      request.log.error({ error }, "engine forwarding failed");
      await releaseConcurrency(request);
      return reply.code(502).send({ error: { code: "engine_unavailable", message: "Execution engine unavailable", request_id: request.requestId } });
    }

    const responseText = await engineResponse.text();
    const responseBody = safeJsonParse(responseText);
    const responseHeaders = {
      "content-type": engineResponse.headers.get("content-type") || "application/json"
    };

    if (idempotencyRedisKey) {
      await redis.setex(
        idempotencyRedisKey,
        config.idempotencyTtlSeconds,
        buildCachedResponse(engineResponse.status, responseHeaders, responseBody)
      );
    }

    const eventPayload = {
      execution_id: randomUUID(),
      request_id: request.requestId,
      project_id: keyRecord.project_id,
      api_key_id: keyRecord.id,
      request: parsed.data,
      response: responseBody,
      status_code: engineResponse.status,
      received_at: new Date().toISOString()
    };

    void redis
      .xadd(config.eventStreamKey, "*", "event", JSON.stringify(eventPayload))
      .catch((error) => request.log.error({ error }, "failed to emit execution event"));

    reply.header("content-type", responseHeaders["content-type"]);
    return reply.code(engineResponse.status).send(responseBody);
  });

  app.addHook("onClose", async () => {
    if (!overrides.redis) {
      await redis.quit();
    }
    if (!overrides.db) {
      await db.end();
    }
  });

  return app;
}

module.exports = {
  createServer,
  parseBearer,
  hashApiKey
};
