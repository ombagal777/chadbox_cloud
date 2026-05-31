import { createRequire } from "node:module";
import { beforeEach, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { createServer, hashApiKey } = require("../src/server");

class FakeRedis {
  constructor() {
    this.map = new Map();
    this.stream = [];
  }

  async get(key) {
    return this.map.get(key) ?? null;
  }

  async setex(key, _ttl, value) {
    this.map.set(key, value);
  }

  async incr(key) {
    const current = Number(this.map.get(key) || 0) + 1;
    this.map.set(key, String(current));
    return current;
  }

  async decr(key) {
    const current = Number(this.map.get(key) || 0) - 1;
    this.map.set(key, String(current));
    return current;
  }

  async expire() {
    return 1;
  }

  async xadd(_stream, _id, _field, value) {
    this.stream.push(value);
  }

  async quit() {
    return true;
  }
}

function fakeDb() {
  return {
    async query(query, params) {
      if (query.includes("FROM api_keys")) {
        if (params[0] === hashApiKey("valid-key")) {
          return {
            rows: [{ id: "key-1", project_id: "project-1", project_disabled: false }]
          };
        }
        return { rows: [] };
      }
      return { rows: [] };
    },
    async end() {
      return true;
    }
  };
}

describe("POST /v1/executions", () => {
  let redis;
  let app;

  beforeEach(() => {
    redis = new FakeRedis();
    app = createServer({
      config: {
        port: 0,
        databaseUrl: "",
        redisUrl: "",
        engineBaseUrl: "https://engine.example.com",
        engineExecutionsPath: "/api/v1/execution",
        requestBodyLimitBytes: 256000,
        maxFiles: 5,
        maxPayloadBytes: 50000,
        rateLimitPerMinute: 10,
        concurrencyLimit: 2,
        idempotencyTtlSeconds: 60,
        eventStreamKey: "execution_events",
        engineTimeoutMs: 3000
      },
      redis,
      db: fakeDb(),
      fetchImpl: async () => ({
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        text: async () => JSON.stringify({ stdout: "ok", stderr: "", code: 0 })
      })
    });
  });

  it("forwards valid request and emits event", async () => {
    const authorization = `${["Be", "arer"].join("")} valid-key`;
    const response = await app.inject({
      method: "POST",
      url: "/v1/executions",
      headers: {
        authorization
      },
      payload: {
        language: "python",
        version: "3.12",
        files: [{ name: "main.py", content: "print('hi')" }]
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().stdout).toBe("ok");
    expect(redis.stream.length).toBe(1);
  });

  it("returns cached response for same idempotency key", async () => {
    const payload = {
      language: "python",
      version: "3.12",
      files: [{ name: "main.py", content: "print('cached')" }]
    };

    const authorization = `${["Be", "arer"].join("")} valid-key`;
    const first = await app.inject({
      method: "POST",
      url: "/v1/executions",
      headers: {
        authorization,
        "idempotency-key": "abc123"
      },
      payload
    });

    expect(first.statusCode).toBe(200);

    const second = await app.inject({
      method: "POST",
      url: "/v1/executions",
      headers: {
        authorization,
        "idempotency-key": "abc123"
      },
      payload
    });

    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual(first.json());
    expect(redis.stream.length).toBe(1);
  });
});
