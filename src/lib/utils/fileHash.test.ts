/**
 * @jest-environment node
 */
import { fileHash } from "./fileHash"

describe("fileHash", () => {
  it("is the SHA-256 of the file's bytes, in lower-case hex", async () => {
    expect(await fileHash(new Blob(["abc"]))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    )
  })
})
