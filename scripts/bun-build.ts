import { basename } from "node:path"
import { cp } from "node:fs/promises"
import { fileURLToPath } from "node:url"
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

const result = await Bun.build({
  entrypoints: [
    "./cli/main.ts",
    "./cli/build/build.worker.ts",
    "./cli/snapshot/snapshot.worker.ts",
    "./lib/index.ts",
  ],
  target: "node",
  outdir: "./dist",
  // Bundle the drawing and simulation schemas independently of the host.
  plugins: [
    {
      name: "bundled-circuit-json-schemas",
      setup(build) {
        build.onResolve({ filter: /^circuit-json$/ }, ({ importer }) => {
          // Hosted IBIS needs 0.0.569. circuit-to-svg still needs exports from 0.0.567.
          const path = importer.replaceAll("\\", "/")
          if (path.includes("/@tscircuit/signal-integrity-pipeline/"))
            return {
              path: Bun.resolveSync(
                "circuit-json-for-pipeline",
                import.meta.dir,
              ),
            }
          if (path.includes("/@tscircuit/circuit-json-to-drawing/")) return
          return { path: "circuit-json", external: true }
        })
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

const { outputs, success } = result

if (!success) {
  console.error("Build failed", result.logs)
  process.exit(1)
}

// Palace's bundled orchestration resolves these scripts beside main.js.
await cp(
  fileURLToPath(
    new URL("./python/", import.meta.resolve("simulate-return-current/palace")),
  ),
  "./dist/cli/python",
  { recursive: true },
)

for (const output of outputs) {
  console.log(
    `${basename(output.path)} ${(output.size / 1024 / 1024).toFixed(2)} MB`,
  )
}

export {}
