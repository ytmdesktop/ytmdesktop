import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { test } from "node:test";

// Node treats .ts files here as CommonJS, so load the source as an ES module
const source = await readFile(
  new URL("./companion-auth-tokens.ts", import.meta.url),
  "utf8",
);
const { readCompanionAuthTokens } = await import(
  `data:text/javascript,${encodeURIComponent(stripTypeScriptTypes(source))}`
);

test("returns the decrypted tokens", async () => {
  const tokens = [{ appId: "app", appName: "App", id: "1" }];
  const decrypt = async (value) =>
    value === "ciphertext" ? JSON.stringify(tokens) : null;
  assert.deepEqual(
    await readCompanionAuthTokens("ciphertext", decrypt),
    tokens,
  );
});

test("returns no tokens when the stored value can't be decrypted", async () => {
  const decrypt = async () => {
    throw new Error("Error while decrypting the ciphertext");
  };
  assert.deepEqual(await readCompanionAuthTokens("corrupt", decrypt), []);
});

for (const [name, encrypted, decrypted] of [
  ["nothing is stored", null, null],
  ["the decrypted value is not JSON", "ciphertext", "not json"],
  ["the decrypted value is not an array", "ciphertext", "{}"],
]) {
  test(`returns no tokens when ${name}`, async () => {
    assert.deepEqual(
      await readCompanionAuthTokens(encrypted, async () => decrypted),
      [],
    );
  });
}
