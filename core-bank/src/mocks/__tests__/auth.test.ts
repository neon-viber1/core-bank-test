import assert from "node:assert/strict";
import { test } from "vitest";
import { AuthError, createDemoAuthAdapter, DEMO_IDENTITIES } from "../auth.js";

const MINUTE = 60_000;

function createHarness(codes: string[] = ["120001", "120002", "120003", "120004", "120005"]) {
  let currentTime = 1_800_000_000_000;
  let codeIndex = 0;
  const adapter = createDemoAuthAdapter({
    now: () => currentTime,
    generateCode: () => codes[codeIndex++] ?? String(120000 + codeIndex).padStart(6, "0"),
  });
  return {
    adapter,
    advance: (milliseconds: number) => { currentTime += milliseconds; },
    now: () => currentTime,
  };
}

function expectAuthError(action: () => unknown, code: AuthError["code"]): void {
  assert.throws(action, (error: unknown) => error instanceof AuthError && error.code === code);
}

function withCrypto(crypto: unknown, action: () => void): void {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: crypto });
  try {
    action();
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "crypto", descriptor);
    else Reflect.deleteProperty(globalThis, "crypto");
  }
}

test("exposes conspicuously synthetic customer and operations identities", () => {
  assert.equal(DEMO_IDENTITIES.length, 3);
  assert.match(DEMO_IDENTITIES[0]!.displayName, /Ray Penber.*DEMO USER/);
  assert.equal(DEMO_IDENTITIES[0]!.role, "customer");
  assert.equal(DEMO_IDENTITIES[1]!.role, "customer");
  assert.equal(DEMO_IDENTITIES[2]!.role, "operations");
});

test("issues and consumes a hinted code for either customer and operations identity", () => {
  const { adapter } = createHarness();
  for (const identity of DEMO_IDENTITIES) {
    const challenge = adapter.beginLogin(identity.id);
    assert.match(challenge.demoCodeHint, /^\d{6}$/);
    const session = adapter.verifyCode(identity.id, challenge.challengeId, challenge.demoCodeHint);
    assert.equal(session.customerId, identity.id);
    assert.equal(session.role, identity.role);
  }
});

test("session IDs are not sequential bearer credentials", () => {
  const { adapter } = createHarness();
  const customerChallenge = adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  const operationsChallenge = adapter.beginLogin(DEMO_IDENTITIES[2]!.id);
  const customerSession = adapter.verifyCode(customerChallenge.identityId, customerChallenge.challengeId, customerChallenge.demoCodeHint);
  const operationsSession = adapter.verifyCode(operationsChallenge.identityId, operationsChallenge.challengeId, operationsChallenge.demoCodeHint);

  assert.notEqual(customerSession.sessionId, "demo-session-1");
  assert.notEqual(operationsSession.sessionId, "demo-session-2");
  expectAuthError(() => adapter.authorize("demo-session-2", { role: "operations" }), "session_unavailable");
  assert.equal(adapter.authorize(operationsSession.sessionId, { role: "operations" }).role, "operations");
});

test("creates sessions with getRandomValues when randomUUID is unavailable", () => {
  const { adapter } = createHarness();
  const challenge = adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  const browserCrypto = {
    getRandomValues: (values: Uint8Array) => {
      values.forEach((_, index) => { values[index] = index; });
      return values;
    },
  };

  withCrypto(browserCrypto, () => {
    const session = adapter.verifyCode(challenge.identityId, challenge.challengeId, challenge.demoCodeHint);
    assert.match(session.sessionId, /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/);
    assert.equal(session.sessionId[14], "4");
    assert.match(session.sessionId[19]!, /[89ab]/);
  });
});

test("leaves a correct-code challenge unconsumed if session randomness is unavailable or fails", () => {
  const { adapter } = createHarness();
  const challenge = adapter.beginLogin(DEMO_IDENTITIES[0]!.id);

  const unavailableSources = [
    {},
    { getRandomValues: () => { throw new Error("random source failed"); } },
  ];
  for (const crypto of unavailableSources) {
    withCrypto(crypto, () => {
      expectAuthError(
        () => adapter.verifyCode(challenge.identityId, challenge.challengeId, challenge.demoCodeHint),
        "session_id_unavailable",
      );
    });
  }

  const session = adapter.verifyCode(challenge.identityId, challenge.challengeId, challenge.demoCodeHint);
  assert.equal(session.role, "customer");
});

test("repeated generated code values do not exhaust allocation", () => {
  let currentTime = 1_800_000_000_000;
  const adapter = createDemoAuthAdapter({
    now: () => currentTime,
    generateCode: () => "777777",
  });
  let challenge = adapter.beginLogin(DEMO_IDENTITIES[0]!.id);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    currentTime += 1;
    const replacement = adapter.beginLogin(challenge.identityId);
    assert.notEqual(replacement.demoCodeHint, challenge.demoCodeHint);
    challenge = replacement;
  }

  assert.equal(adapter.verifyCode(challenge.identityId, challenge.challengeId, challenge.demoCodeHint).role, "customer");
  adapter.reset();
  const afterReset = adapter.beginLogin(challenge.identityId);
  assert.notEqual(afterReset.demoCodeHint, challenge.demoCodeHint);
});

test("rejects an unknown identity", () => {
  const { adapter } = createHarness();
  expectAuthError(() => adapter.beginLogin("real-customer"), "unknown_identity");
});

test("rejects wrong codes and locks after the third attempt", () => {
  const { adapter } = createHarness();
  const challenge = adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  expectAuthError(() => adapter.verifyCode(challenge.identityId, challenge.challengeId, "000000"), "invalid_code");
  expectAuthError(() => adapter.verifyCode(challenge.identityId, challenge.challengeId, "000000"), "invalid_code");
  expectAuthError(() => adapter.verifyCode(challenge.identityId, challenge.challengeId, "000000"), "challenge_locked");
  expectAuthError(() => adapter.verifyCode(challenge.identityId, challenge.challengeId, challenge.demoCodeHint), "challenge_locked");
});

test("accepts the code immediately before expiry and rejects it at the deadline", () => {
  const beforeDeadline = createHarness();
  const liveChallenge = beforeDeadline.adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  beforeDeadline.advance(5 * MINUTE - 1);
  assert.equal(beforeDeadline.adapter.verifyCode(liveChallenge.identityId, liveChallenge.challengeId, liveChallenge.demoCodeHint).role, "customer");

  const atDeadline = createHarness();
  const expiredChallenge = atDeadline.adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  atDeadline.advance(5 * MINUTE);
  expectAuthError(() => atDeadline.adapter.verifyCode(expiredChallenge.identityId, expiredChallenge.challengeId, expiredChallenge.demoCodeHint), "challenge_expired");
});

test("consumes a challenge once and does not issue a second session on replay", () => {
  const { adapter } = createHarness();
  const challenge = adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  const session = adapter.verifyCode(challenge.identityId, challenge.challengeId, challenge.demoCodeHint);
  expectAuthError(() => adapter.verifyCode(challenge.identityId, challenge.challengeId, challenge.demoCodeHint), "challenge_consumed");
  assert.equal(adapter.getSession(session.sessionId)?.sessionId, session.sessionId);
});

test("a new login invalidates the previous challenge for that identity", () => {
  const { adapter } = createHarness();
  const first = adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  const second = adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  assert.notEqual(first.challengeId, second.challengeId);
  expectAuthError(() => adapter.verifyCode(first.identityId, first.challengeId, first.demoCodeHint), "challenge_unavailable");
  assert.equal(adapter.verifyCode(second.identityId, second.challengeId, second.demoCodeHint).role, "customer");
});

test("requires the current challenge identity and isolates challenges by customer", () => {
  const { adapter } = createHarness();
  const ray = adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  const morgan = adapter.beginLogin(DEMO_IDENTITIES[1]!.id);
  expectAuthError(() => adapter.verifyCode(morgan.identityId, ray.challengeId, ray.demoCodeHint), "challenge_unavailable");
  assert.equal(adapter.verifyCode(ray.identityId, ray.challengeId, ray.demoCodeHint).customerId, ray.identityId);
  assert.equal(adapter.verifyCode(morgan.identityId, morgan.challengeId, morgan.demoCodeHint).customerId, morgan.identityId);
});

test("rejects resend just before cooldown and replaces the code exactly at cooldown", () => {
  const { adapter, advance } = createHarness();
  const original = adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  advance(30_000 - 1);
  expectAuthError(() => adapter.resendCode(original.identityId, original.challengeId), "resend_cooldown");
  advance(1);
  const replacement = adapter.resendCode(original.identityId, original.challengeId);
  assert.notEqual(replacement.challengeId, original.challengeId);
  assert.notEqual(replacement.demoCodeHint, original.demoCodeHint);
  expectAuthError(() => adapter.verifyCode(original.identityId, replacement.challengeId, original.demoCodeHint), "invalid_code");
  expectAuthError(() => adapter.verifyCode(original.identityId, original.challengeId, original.demoCodeHint), "challenge_unavailable");
  assert.equal(adapter.verifyCode(replacement.identityId, replacement.challengeId, replacement.demoCodeHint).role, "customer");
});

test("allows resend after expiry and lockout", () => {
  const expired = createHarness();
  const expiredChallenge = expired.adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  expired.advance(5 * MINUTE);
  const afterExpiry = expired.adapter.resendCode(expiredChallenge.identityId, expiredChallenge.challengeId);
  assert.equal(expired.adapter.verifyCode(afterExpiry.identityId, afterExpiry.challengeId, afterExpiry.demoCodeHint).role, "customer");

  const locked = createHarness();
  const lockedChallenge = locked.adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  expectAuthError(() => locked.adapter.verifyCode(lockedChallenge.identityId, lockedChallenge.challengeId, "000000"), "invalid_code");
  expectAuthError(() => locked.adapter.verifyCode(lockedChallenge.identityId, lockedChallenge.challengeId, "000000"), "invalid_code");
  expectAuthError(() => locked.adapter.verifyCode(lockedChallenge.identityId, lockedChallenge.challengeId, "000000"), "challenge_locked");
  locked.advance(30_000);
  const afterLockout = locked.adapter.resendCode(lockedChallenge.identityId, lockedChallenge.challengeId);
  assert.equal(locked.adapter.verifyCode(afterLockout.identityId, afterLockout.challengeId, afterLockout.demoCodeHint).role, "customer");
});

test("does not allow resend after consumption", () => {
  const { adapter } = createHarness();
  const challenge = adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  adapter.verifyCode(challenge.identityId, challenge.challengeId, challenge.demoCodeHint);
  expectAuthError(() => adapter.resendCode(challenge.identityId, challenge.challengeId), "challenge_consumed");
});

test("refuses stale codes across login, resend and adapter reset", () => {
  const harness = createHarness(["230001", "230002", "230003", "230004"]);
  const first = harness.adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  harness.advance(30_000);
  const resent = harness.adapter.resendCode(first.identityId, first.challengeId);
  expectAuthError(() => harness.adapter.verifyCode(resent.identityId, resent.challengeId, first.demoCodeHint), "invalid_code");
  harness.adapter.reset();
  const restarted = harness.adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  assert.notEqual(restarted.challengeId, first.challengeId);
  assert.notEqual(restarted.demoCodeHint, first.demoCodeHint);
  expectAuthError(() => harness.adapter.verifyCode(first.identityId, first.challengeId, first.demoCodeHint), "challenge_unavailable");
  assert.equal(harness.adapter.verifyCode(restarted.identityId, restarted.challengeId, restarted.demoCodeHint).role, "customer");
});

test("rejects expired sessions at the exact deadline", () => {
  const harness = createHarness();
  const challenge = harness.adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  const session = harness.adapter.verifyCode(challenge.identityId, challenge.challengeId, challenge.demoCodeHint);
  harness.advance(30 * MINUTE - 1);
  assert.equal(harness.adapter.getSession(session.sessionId)?.sessionId, session.sessionId);
  harness.advance(1);
  assert.equal(harness.adapter.getSession(session.sessionId), null);
  expectAuthError(() => harness.adapter.authorize(session.sessionId), "session_unavailable");
});

test("prunes all expired sessions when the adapter is used after expiry", () => {
  const harness = createHarness();
  const firstChallenge = harness.adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  const firstSession = harness.adapter.verifyCode(firstChallenge.identityId, firstChallenge.challengeId, firstChallenge.demoCodeHint);
  const secondChallenge = harness.adapter.beginLogin(DEMO_IDENTITIES[1]!.id);
  const secondSession = harness.adapter.verifyCode(secondChallenge.identityId, secondChallenge.challengeId, secondChallenge.demoCodeHint);
  const storedSessions = Reflect.get(harness.adapter, "sessions") as Map<string, unknown>;

  assert.equal(storedSessions.size, 2);
  harness.advance(30 * MINUTE);
  assert.equal(harness.adapter.getSession(firstSession.sessionId), null);
  assert.equal(storedSessions.size, 0);
  assert.equal(harness.adapter.getSession(secondSession.sessionId), null);
});

test("sign-out invalidates only the selected session", () => {
  const { adapter } = createHarness();
  const firstChallenge = adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  const firstSession = adapter.verifyCode(firstChallenge.identityId, firstChallenge.challengeId, firstChallenge.demoCodeHint);
  const secondChallenge = adapter.beginLogin(DEMO_IDENTITIES[1]!.id);
  const secondSession = adapter.verifyCode(secondChallenge.identityId, secondChallenge.challengeId, secondChallenge.demoCodeHint);
  adapter.signOut(firstSession.sessionId);
  assert.equal(adapter.getSession(firstSession.sessionId), null);
  assert.equal(adapter.getSession(secondSession.sessionId)?.sessionId, secondSession.sessionId);
});

test("reset clears challenges and sessions while preserving synthetic identities", () => {
  const { adapter } = createHarness();
  const challenge = adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  const session = adapter.verifyCode(challenge.identityId, challenge.challengeId, challenge.demoCodeHint);
  adapter.reset();
  assert.equal(adapter.getSession(session.sessionId), null);
  expectAuthError(() => adapter.verifyCode(challenge.identityId, challenge.challengeId, challenge.demoCodeHint), "challenge_unavailable");
  assert.deepEqual(adapter.listDemoIdentities(), DEMO_IDENTITIES);
  const fresh = adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  assert.notEqual(fresh.challengeId, challenge.challengeId);
});

test("authorizes customer ownership and keeps operations role isolated", () => {
  const { adapter } = createHarness();
  const customerChallenge = adapter.beginLogin(DEMO_IDENTITIES[0]!.id);
  const customerSession = adapter.verifyCode(customerChallenge.identityId, customerChallenge.challengeId, customerChallenge.demoCodeHint);
  assert.equal(adapter.authorize(customerSession.sessionId, { customerId: customerSession.customerId }).role, "customer");
  expectAuthError(() => adapter.authorize(customerSession.sessionId, { customerId: DEMO_IDENTITIES[1]!.id }), "forbidden");
  expectAuthError(() => adapter.authorize(customerSession.sessionId, { role: "operations" }), "forbidden");

  const operationsChallenge = adapter.beginLogin(DEMO_IDENTITIES[2]!.id);
  const operationsSession = adapter.verifyCode(operationsChallenge.identityId, operationsChallenge.challengeId, operationsChallenge.demoCodeHint);
  assert.equal(adapter.authorize(operationsSession.sessionId, { role: "operations" }).role, "operations");
  expectAuthError(() => adapter.authorize(operationsSession.sessionId, { role: "customer" }), "forbidden");
  expectAuthError(() => adapter.authorize(operationsSession.sessionId, { customerId: DEMO_IDENTITIES[0]!.id }), "forbidden");
});
