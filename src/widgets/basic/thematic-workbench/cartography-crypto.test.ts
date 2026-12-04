import { afterEach, expect, it, vi } from "vitest"
import { sha256Bytes } from "./cartography-crypto"

afterEach(() => vi.unstubAllGlobals())

it("keeps the same SHA-256 on the HTTP gateway and hashes only the selected bytes", async () => {
  vi.stubGlobal("crypto", {})
  const bytes = new TextEncoder().encode("_abc_").subarray(1, 4)
  const digest = await sha256Bytes(bytes)
  expect(Buffer.from(digest).toString("hex")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
})
