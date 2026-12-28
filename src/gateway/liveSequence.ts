import { MyInvoisClient } from "./myinvoisClient.js";

export interface LiveSequenceInput {
  tin: string;
  idType: "BRN" | "NRIC" | "PASSPORT" | "ARMY";
  idValue: string;
  documents: unknown[];
  cancellationReason: string;
  pollIntervalMs?: number;
  maxPolls?: number;
}

export interface LiveSequenceResult {
  accessTokenAcquired: boolean;
  tinValid: boolean;
  submission: unknown;
  submissionUid?: string;
  polling: unknown[];
  uuid?: string;
  cancellation?: unknown;
}

function findString(value: unknown, keys: string[]): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (keys.includes(key) && typeof child === "string") return child;
  }
  for (const child of Object.values(value as Record<string, unknown>)) {
    const found = findString(child, keys);
    if (found) return found;
  }
  return undefined;
}

function statusText(value: unknown): string {
  return JSON.stringify(value).toLowerCase();
}

export async function runSandboxLiveSequence(
  client: MyInvoisClient,
  input: LiveSequenceInput
): Promise<LiveSequenceResult> {
  await client.getAccessToken();
  const tinValid = await client.validateTin(input.tin, input.idType, input.idValue);
  if (!tinValid) throw new Error("Sandbox TIN validation failed");

  const submission = await client.submitDocuments(input.documents);
  const submissionUid = findString(submission, ["submissionUid", "submissionUID"]);
  if (!submissionUid) throw new Error("Submission response did not include submissionUid");

  const polling: unknown[] = [];
  let uuid: string | undefined;
  const intervalMs = input.pollIntervalMs ?? 3000;
  const maxPolls = input.maxPolls ?? 20;
  for (let index = 0; index < maxPolls; index++) {
    const result = await client.getSubmission(submissionUid);
    polling.push(result);
    const text = statusText(result);
    if (text.includes("valid") && !text.includes("invalid")) {
      uuid = findString(result, ["uuid", "documentUuid", "documentUUID"]);
      if (!uuid) {
        const accepted = findString(submission, ["uuid", "documentUuid", "documentUUID"]);
        uuid = accepted;
      }
      break;
    }
    if (text.includes("invalid") || text.includes("partially valid")) break;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  if (!uuid) {
    return {
      accessTokenAcquired: true,
      tinValid,
      submission,
      submissionUid,
      polling
    };
  }
  const cancellation = await client.cancelDocument(uuid, input.cancellationReason);
  return {
    accessTokenAcquired: true,
    tinValid,
    submission,
    submissionUid,
    polling,
    uuid,
    cancellation
  };
}
