// Public display reference only. The original, full payment ID remains the
// stored identity. Derive a stable code for both UUIDs and imported records.
export function receiptNumber(id: string) {
  let code = 0xcbf29ce484222325n
  for (const byte of new TextEncoder().encode(id))
    code = BigInt.asUintN(64, (code ^ BigInt(byte)) * 0x100000001b3n)
  const hex = code.toString(16).padStart(16, '0').toUpperCase()
  return 'P10-' + hex.slice(0, 8) + '-' + hex.slice(8)
}
