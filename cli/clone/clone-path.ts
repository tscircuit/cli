import * as fs from "node:fs"
import * as path from "node:path"

// Windows treats these names as devices, even when they have an extension.
const deviceName =
  /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³]) *(?:\.|$)/i

export const isSafeCloneName = (name: string) =>
  name.length > 0 &&
  !name.includes("\0") &&
  !/[\\/:]/.test(name) &&
  !/[. ]$/.test(name) &&
  !deviceName.test(name)

export function getPackageRelativePath(registryPath: unknown) {
  if (typeof registryPath !== "string") return null
  // Older registry entries use a single leading slash for the package root.
  const relativePath = registryPath.replace(/^\//, "")
  const parts = relativePath.split("/")
  if (
    relativePath.startsWith("/") ||
    !isSafeCloneName(parts.at(-1)!) ||
    !parts.every((part) => part === "" || part === "." || isSafeCloneName(part))
  ) {
    return null
  }
  return path.posix.normalize(relativePath)
}

// Check the root, each existing parent and the leaf without following links.
// A missing parent means the rest of this validated relative path is new.
export function resolveCloneFile(directory: string, registryPath: string) {
  const relativePath = getPackageRelativePath(registryPath)
  if (relativePath === null) return null

  const destination = path.join(directory, relativePath)
  let current = directory
  for (const part of relativePath.split("/")) {
    const parent = fs.lstatSync(current, { throwIfNoEntry: false })
    if (!parent) return destination
    if (!parent.isDirectory()) return null
    current = path.join(current, part)
  }
  const file = fs.lstatSync(current, { throwIfNoEntry: false })
  return !file || (file.isFile() && file.nlink === 1) ? destination : null
}

export function writeCloneFile(
  directory: string,
  registryPath: string,
  content: string | Buffer,
) {
  const destination = resolveCloneFile(directory, registryPath)
  if (destination === null) {
    throw new Error(`Unsafe clone destination: ${JSON.stringify(registryPath)}`)
  }
  fs.mkdirSync(path.dirname(destination), { recursive: true })
  const { O_CREAT, O_WRONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants
  const fd = fs.openSync(
    destination,
    O_CREAT | O_WRONLY | (O_NOFOLLOW ?? 0) | (O_NONBLOCK ?? 0),
  )
  try {
    // Check the opened file before truncating an existing merge target.
    const file = fs.fstatSync(fd)
    if (!file.isFile() || file.nlink !== 1) {
      throw new Error(
        `Unsafe clone destination: ${JSON.stringify(destination)}`,
      )
    }
    fs.ftruncateSync(fd)
    fs.writeFileSync(fd, content)
  } finally {
    fs.closeSync(fd)
  }
}
