import { cp } from "node:fs/promises"
import { basename } from "node:path"
import { fileURLToPath } from "node:url"
import type { BuildConfig } from "bun"
// @ts-ignore
import tscircuitPackageJson from "tscircuit/package.json"

const tscircuitPackageJsonDeps = Object.keys(tscircuitPackageJson.dependencies)

const ALLOW_BUNDLING = [
  // Keep compiler consumers in the CLI bundle so their TypeScript imports
  // resolve to the CLI's compatible dependency, not the project's compiler.
  "@rollup/plugin-typescript",
  "rollup-plugin-dts",
  "@tscircuit/runframe",
  "calculate-elbow",
  "poppygl",
  "circuit-json-to-pnp-csv",
]

export const getBunBuildConfig = (outdir = "./dist"): BuildConfig => ({
  entrypoints: [
    "./cli/main.ts",
    "./cli/build/build.worker.ts",
    "./cli/snapshot/snapshot.worker.ts",
    "./lib/index.ts",
  ],
  target: "node",
  outdir,
  // The drawing renderer and simulation pipeline use newer Circuit JSON schemas.
  plugins: [
    {
      name: "bundled-circuit-json-schemas",
      setup(build) {
        build.onResolve({ filter: /^circuit-json$/ }, ({ importer }) =>
          /[/\\]@tscircuit[/\\](?:circuit-json-to-drawing|signal-integrity-pipeline)[/\\]/.test(
            importer,
          )
            ? undefined
            : { path: "circuit-json", external: true },
        )
      },
    },
    {
      name: "replace-bundled-make-vfs",
      setup(build) {
        build.onResolve({ filter: /^make-vfs$/ }, () => ({
          path: fileURLToPath(
            new URL("../lib/shared/virtual-file-system.ts", import.meta.url),
          ),
        }))
      },
    },
  ],
  external: [
    ...tscircuitPackageJsonDeps.filter(
      (dep) => dep !== "circuit-json" && !ALLOW_BUNDLING.includes(dep),
    ),
    "zod",
    "tscircuit",
    "typescript",
    "circuit-to-svg",
    "@types/*",
    "react",
    "react-dom",
    "react-reconciler",
  ],
})

if (import.meta.main) {
  const result = await Bun.build(getBunBuildConfig())
  const { outputs, success } = result

  if (!success) {
    console.error("Build failed", result.logs)
    process.exit(1)
  }

  // Palace's bundled orchestration resolves these scripts beside main.js.
  await cp(
    fileURLToPath(
      new URL(
        "./python/",
        import.meta.resolve("simulate-return-current/palace"),
      ),
    ),
    "./dist/cli/python",
    { recursive: true },
  )

  for (const output of outputs) {
    console.log(
      `${basename(output.path)} ${(output.size / 1024 / 1024).toFixed(2)} MB`,
    )
  }
}
