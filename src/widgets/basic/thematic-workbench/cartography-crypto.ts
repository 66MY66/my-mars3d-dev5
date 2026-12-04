import { sha256 } from "js-sha256"
import { v4 as uuidv4 } from "uuid"

export async function sha256Bytes(data: BufferSource): Promise<ArrayBuffer> {
  const subtle = globalThis.crypto?.subtle
  if (subtle) { return subtle.digest("SHA-256", data) }
  const bytes = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data)
  return sha256.arrayBuffer(bytes)
}

export function cartographyUuid(): string {
  return globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : uuidv4()
}
