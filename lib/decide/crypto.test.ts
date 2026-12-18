import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { describe, it } from "node:test";
import { dec, decJson, decOpt, decisionsKey, enc, encJson, encOpt } from "./crypto";

const key = randomBytes(32);

describe("decision crypto", () => {
  it("round-trips text, including non-ASCII", () => {
    const plain = "Mở văn phòng ở Hà Nội? 🏢";
    const c = enc(plain, key);
    assert.notEqual(c, plain);
    assert.ok(!c.includes("Hà Nội"));
    assert.equal(dec(c, key), plain);
  });
  it("each encryption is different (random IV)", () => assert.notEqual(enc("same", key), enc("same", key)));
  it("a different key cannot read it", () => assert.throws(() => dec(enc("secret", key), randomBytes(32))));
  it("tampering is detected", () => {
    const parts = enc("secret", key).split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    assert.throws(() => dec(parts.join("."), key));
  });
  it("optional and JSON helpers", () => {
    assert.equal(encOpt("", key), null);
    assert.equal(decOpt(null, key), null);
    assert.deepEqual(decJson(encJson([{ risk: "r", sign: "s" }], key), [], key), [{ risk: "r", sign: "s" }]);
    assert.deepEqual(decJson(null, ["fallback"], key), ["fallback"]);
  });
  it("the key must be set and 32 bytes; WHOOP's variable is not used", () => {
    assert.throws(() => decisionsKey({ WHOOP_TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("base64") } as unknown as NodeJS.ProcessEnv), /DECISIONS_ENCRYPTION_KEY is not set/);
    assert.throws(() => decisionsKey({ DECISIONS_ENCRYPTION_KEY: randomBytes(16).toString("base64") } as unknown as NodeJS.ProcessEnv), /32 bytes/);
    assert.equal(decisionsKey({ DECISIONS_ENCRYPTION_KEY: key.toString("base64") } as unknown as NodeJS.ProcessEnv).length, 32);
  });
});
