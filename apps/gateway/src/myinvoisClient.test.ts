import assert from "node:assert/strict";
import test from "node:test";
import { MyInvoisClient } from "./myinvoisClient.js";

test("OAuth token is shared by concurrent protected calls", async () => {
  let loginCalls = 0;
  let protectedCalls = 0;
  const fetchImpl = async (input: string | URL | Request) => {
    const url = String(input);
    if (url.endsWith("/connect/token")) {
      loginCalls++;
      return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    }
    protectedCalls++;
    return new Response("{}", { status: 200 });
  };

  const client = new MyInvoisClient({
    baseUrl: "https://example.test",
    clientSecret: "secret",
    fetch: fetchImpl
  });
  await Promise.all([
    client.getSubmission("submission"),
    client.getSubmission("submission")
  ]);

  assert.equal(loginCalls, 1);
  assert.equal(protectedCalls, 2);
});

test("429 is retried using Retry-After", async () => {
  let calls = 0;
  const delays: number[] = [];
  const fetchImpl = async (input: string | URL | Request) => {
    const url = String(input);
    if (url.endsWith("/connect/token")) {
      return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }), { status: 200 });
    }
    calls++;
    if (calls === 1) {
      return new Response("busy", { status: 429, headers: { "retry-after": "0" } });
    }
    return new Response("{}", { status: 200 });
  };
  const client = new MyInvoisClient({
    baseUrl: "https://example.test",
    clientSecret: "secret",
    fetch: fetchImpl,
    sleep: async (milliseconds) => {
      delays.push(milliseconds);
    }
  });

  await client.getSubmission("submission");
  assert.equal(calls, 2);
  assert.deepEqual(delays, [0]);
});

test("cancellation abort reaches fetch", async () => {
  const fetchImpl = async (_input: string | URL | Request, init?: RequestInit) => {
    if (String(_input).endsWith("/connect/token")) {
      return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }), { status: 200 });
    }
    return await new Promise<Response>((_resolve, reject) => {
      if (init?.signal?.aborted) {
        reject(init.signal.reason);
        return;
      }
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
    });
  };
  const client = new MyInvoisClient({
    baseUrl: "https://example.test",
    clientSecret: "secret",
    fetch: fetchImpl
  });
  const controller = new AbortController();
  const request = client.getSubmission("submission", 1, 100, controller.signal);
  controller.abort(new Error("cancelled"));
  await assert.rejects(request);
});
