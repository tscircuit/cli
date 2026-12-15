import { expect, test } from "bun:test"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { resolve } from "import-meta-resolve"
import { satisfies } from "semver"
import cliPackage from "../../package.json"

type PackageManifest = {
  name: string
  version: string
  dependencies: Record<string, string>
  optionalDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

function readPackage(entryUrl: string): PackageManifest {
  let directory = path.dirname(fileURLToPath(entryUrl))
  while (directory !== path.dirname(directory)) {
    const manifest = path.join(directory, "package.json")
    if (fs.existsSync(manifest)) {
      return JSON.parse(fs.readFileSync(manifest, "utf8"))
    }
    directory = path.dirname(directory)
  }
  throw new Error(`No package.json found for ${entryUrl}`)
}

function getPreviewOverride(name: string) {
  const override = Object.entries(cliPackage.overrides).find(
    ([key]) => key === name,
  )?.[1]
  if (!override?.startsWith("https://pkg.pr.new/")) return undefined
  expect(override.split("@").at(-1)).toMatch(/^[a-f0-9]{40}$/)
  return override
}

test("installed core and autorouter follow the tscircuit dependency contract", () => {
  const tscircuitEntry = resolve("tscircuit", import.meta.url)
  const tscircuitPackage = readPackage(tscircuitEntry)
  // The public tscircuit package includes the CLI. Developing the CLI against
  // libonly breaks that installation cycle while preserving its library deps.
  if (cliPackage.devDependencies.tscircuit.startsWith("https://pkg.pr.new/")) {
    expect(cliPackage.devDependencies.tscircuit.split("@").at(-1)).toMatch(
      /^[a-f0-9]{40}$/,
    )
  } else {
    expect(cliPackage.devDependencies.tscircuit).toEndWith("-libonly")
  }
  expect(tscircuitPackage.version).toEndWith("-libonly")
  expect(tscircuitPackage.dependencies).not.toHaveProperty("@tscircuit/cli")
  expect(tscircuitPackage.optionalDependencies ?? {}).not.toHaveProperty(
    "@tscircuit/cli",
  )
  for (const name of Object.keys(tscircuitPackage.dependencies)) {
    // Bun can hoist a helper’s private dependency ahead of tscircuit’s version.
    // This development-only mirror must track tscircuit's range exactly.
    if (
      name === "@tscircuit/footprinter" ||
      name === "poppygl" ||
      name === "circuit-json"
    ) {
      expect(cliPackage.devDependencies[name]).toBe(
        getPreviewOverride(name) ?? tscircuitPackage.dependencies[name],
      )
    } else {
      expect(cliPackage.devDependencies).not.toHaveProperty(name)
    }
    expect(cliPackage.peerDependencies).not.toHaveProperty(name)
    if (!getPreviewOverride(name))
      expect(cliPackage.overrides).not.toHaveProperty(name)
  }
  const coreEntry = resolve("@tscircuit/core", tscircuitEntry)
  const routerEntry = resolve("@tscircuit/capacity-autorouter", tscircuitEntry)

  for (const [name, entry] of [
    ["@tscircuit/core", coreEntry],
    ["@tscircuit/capacity-autorouter", routerEntry],
    ["@tscircuit/props", resolve("@tscircuit/props", tscircuitEntry)],
    ["circuit-json", resolve("circuit-json", tscircuitEntry)],
  ]) {
    if (getPreviewOverride(name)) {
      expect(resolve(name, import.meta.url)).toBe(entry)
    } else {
      expect(
        satisfies(
          readPackage(entry).version,
          tscircuitPackage.dependencies[name],
        ),
      ).toBe(true)
      expect(cliPackage.overrides).not.toHaveProperty(name)
    }
  }
  for (const name of Object.keys(
    readPackage(coreEntry).peerDependencies ?? {},
  )) {
    if (!(name in tscircuitPackage.dependencies)) continue
    expect(resolve(name, coreEntry)).toBe(resolve(name, tscircuitEntry))
  }
})
