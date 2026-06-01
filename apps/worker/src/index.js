const { randomUUID } = require("node:crypto");
const Redis = require("ioredis");
const { Pool } = require("pg");
const { PutObjectCommand, S3Client } = require("@aws-sdk/client-s3");

const config = {
  databaseUrl: process.env.DATABASE_URL,
  redisUrl: process.env.REDIS_URL || "redis://localhost:6379",
  streamKey: process.env.EVENT_STREAM_KEY || "execution_events",
  workerGroup: process.env.WORKER_GROUP || "execution_workers",
  workerName: process.env.WORKER_NAME || `worker-${randomUUID()}`,
  logPreviewBytes: Number(process.env.LOG_PREVIEW_BYTES || 1024),
  uploadThresholdBytes: Number(process.env.LOG_UPLOAD_THRESHOLD_BYTES || 2048),
  retentionDays: Number(process.env.LOG_RETENTION_DAYS || 14),
  s3Bucket: process.env.S3_BUCKET,
  s3Endpoint: process.env.S3_ENDPOINT,
  s3Region: process.env.S3_REGION || "us-east-1",
  s3AccessKey: process.env.S3_ACCESS_KEY,
  s3SecretKey: process.env.S3_SECRET_KEY,
  s3ForcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true"
};

const redis = new Redis(config.redisUrl);
const db = new Pool({ connectionString: config.databaseUrl });

redis.on("error", (error) => {
  console.error("redis client error", error);
});

const s3 =
  config.s3Bucket && config.s3Endpoint
    ? new S3Client({
        endpoint: config.s3Endpoint,
        region: config.s3Region,
        forcePathStyle: config.s3ForcePathStyle,
        credentials: {
          accessKeyId: config.s3AccessKey,
          secretAccessKey: config.s3SecretKey
        }
      })
    : null;

async function ensureConsumerGroup() {
  try {
    await redis.xgroup("CREATE", config.streamKey, config.workerGroup, "$", "MKSTREAM");
  } catch (error) {
    if (!String(error.message).includes("BUSYGROUP")) {
      throw error;
    }
  }
}

async function uploadLogIfNeeded(executionId, type, value) {
  const text = typeof value === "string" ? value : "";
  const preview = text.slice(0, config.logPreviewBytes);
  if (!text || Buffer.byteLength(text, "utf8") < config.uploadThresholdBytes || !s3) {
    return { preview, url: null };
  }

  const objectKey = `executions/${executionId}/${type}.log`;
  const expiresAt = new Date(Date.now() + config.retentionDays * 24 * 60 * 60 * 1000);

  await s3.send(
    new PutObjectCommand({
      Bucket: config.s3Bucket,
      Key: objectKey,
      Body: text,
      ContentType: "text/plain",
      Expires: expiresAt
    })
  );

  const url = `${config.s3Endpoint.replace(/\/$/, "")}/${config.s3Bucket}/${objectKey}`;
  return { preview, url };
}

async function persistExecution(rawEvent) {
  const event = JSON.parse(rawEvent);
  const response = event.response || {};

  const stdout = await uploadLogIfNeeded(event.execution_id, "stdout", response.stdout || "");
  const stderr = await uploadLogIfNeeded(event.execution_id, "stderr", response.stderr || "");

  await db.query(
    `INSERT INTO executions (
      id,
      request_id,
      project_id,
      api_key_id,
      language,
      version,
      status_code,
      success,
      duration_ms,
      stdout_preview,
      stderr_preview,
      stdout_log_url,
      stderr_log_url,
      output_limit_exceeded
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14
    )
    ON CONFLICT (id) DO NOTHING`,
    [
      event.execution_id,
      event.request_id,
      event.project_id,
      event.api_key_id,
      event.request.language,
      event.request.version,
      event.status_code,
      event.status_code >= 200 && event.status_code < 400,
      response.time || null,
      stdout.preview,
      stderr.preview,
      stdout.url,
      stderr.url,
      Boolean(response.output_limit_exceeded)
    ]
  );
}

async function run() {
  await ensureConsumerGroup();

  while (true) {
    const entries = await redis.xreadgroup(
      "GROUP",
      config.workerGroup,
      config.workerName,
      "BLOCK",
      5000,
      "COUNT",
      10,
      "STREAMS",
      config.streamKey,
      ">"
    );

    if (!entries) {
      continue;
    }

    for (const [, messages] of entries) {
      for (const [messageId, fields] of messages) {
        const eventIndex = fields.findIndex((field) => field === "event");
        if (eventIndex === -1) {
          await redis.xack(config.streamKey, config.workerGroup, messageId);
          continue;
        }

        const eventPayload = fields[eventIndex + 1];

        try {
          await persistExecution(eventPayload);
          await redis.xack(config.streamKey, config.workerGroup, messageId);
        } catch (error) {
          console.error("failed to process event", error);
        }
      }
    }
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
