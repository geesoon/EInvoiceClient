import assert from "node:assert/strict";
import test from "node:test";
import { runSandboxLiveSequence } from "./liveSequence.js";
import { MyInvoisClient } from "./myinvoisClient.js";

test("sandbox live sequence runs login, TIN, submit, poll and cancel", async () => {
  let loginCalls = 0;
  let submittedBody: unknown;
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/connect/token")) {
      loginCalls++;
      return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }), { status: 200 });
    }
    if (url.includes("/taxpayer/validate/")) {
      return new Response(null, { status: 200 });
    }
    if (url.endsWith("/documentsubmissions")) {
      submittedBody = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({
        submissionUid: "submission-1",
        acceptedDocuments: [{ uuid: "document-1", invoiceCodeNumber: "INV-1" }]
      }), { status: 202 });
    }
    if (url.includes("/documentsubmissions/submission-1")) {
      return new Response(JSON.stringify({
        submissionUid: "submission-1",
        overallStatus: "valid",
        documentSummary: [{ uuid: "document-1", status: "Valid" }]
      }), { status: 200 });
    }
    if (url.includes("/documents/state/document-1/state")) {
      return new Response(JSON.stringify({ uuid: "document-1", status: "Cancelled" }), { status: 200 });
    }
    return new Response("unexpected", { status: 404 });
  };

  const client = new MyInvoisClient({
    baseUrl: "https://sandbox.example",
    clientId: "sandbox-client",
    clientSecret: "sandbox-secret",
    fetch: fetchImpl,
    sleep: async () => undefined
  });
  const result = await runSandboxLiveSequence(client, {
    tin: "C123",
    idType: "BRN",
    idValue: "202401000001",
    documents: [{ format: "JSON", document: "base64", documentHash: "hash", codeNumber: "INV-1" }],
    cancellationReason: "Sandbox test"
  });

  assert.equal(loginCalls, 1);
  assert.deepEqual(submittedBody, {
    documents: [{ format: "JSON", document: "base64", documentHash: "hash", codeNumber: "INV-1" }]
  });
  assert.equal(result.tinValid, true);
  assert.equal(result.submissionUid, "submission-1");
  assert.equal(result.uuid, "document-1");
  assert.equal((result.cancellation as { status: string }).status, "Cancelled");
});
