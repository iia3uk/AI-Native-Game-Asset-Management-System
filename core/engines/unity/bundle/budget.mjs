const MiB = 1024 ** 2
const diskReserve = 160 * MiB
const baselineOutput = 128 * MiB
const expandedMemoryFloor = 512 * MiB

export const maximumBundleOutput = 384 * MiB

export function bundleOutputBudget({ inputBytes, freeBytes, memoryBytes, inspectOnly }) {
  const remaining = freeBytes - BigInt(inputBytes + diskReserve)
  if (remaining < 0n) return null
  if (inspectOnly) return 0
  // Reserve space for the raw output, PNG publication and bounded temporary work.
  const diskLimit = remaining / 3n
  if (!diskLimit) return null
  const memoryLimit = BigInt(memoryBytes >= expandedMemoryFloor ? maximumBundleOutput : baselineOutput)
  return Number(diskLimit < memoryLimit ? diskLimit : memoryLimit)
}
