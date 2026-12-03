import { join } from "node:path"
import { getCliConfig } from "lib/cli-config"
import { getCliTestFixture } from "./get-cli-test-fixture"

export async function getPowerReferenceFixture(
  options: Parameters<typeof getCliTestFixture>[0] = {},
) {
  const fixture = await getCliTestFixture(options)
  // fake-snippets 0.0.229 still has the older JSON-body reference lookup.
  // Adapt only this endpoint to the deployed GET/query contract. All other
  // package and release operations use the normal registry fixture server.
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url)
      if (url.pathname.endsWith("/datasheets/list_reference_designs")) {
        const chip = url.searchParams.get("chip_name")?.toLowerCase()
        return Response.json({
          reference_designs: fixture.registryDb.packages
            .filter(
              (pkg) =>
                pkg.is_public &&
                !pkg.is_private &&
                !pkg.is_unlisted &&
                pkg.last_built_release_id &&
                pkg.reference_design_chip_names?.some(
                  (name) => name.toLowerCase() === chip,
                ),
            )
            .map((pkg) => ({
              name: pkg.name,
              package_release_id: pkg.last_built_release_id,
            })),
        })
      }
      const target = `${fixture.registryApiUrl}${url.pathname.replace(/^\/api/, "")}${url.search}`
      return fetch(new Request(target, request))
    },
  })
  getCliConfig({ configDir: join(fixture.tmpDir, ".config") }).set(
    "registryApiUrl",
    `http://localhost:${server.port}/api`,
  )
  globalThis.deferredCleanupFns.push(async () => {
    server.stop(true)
  })
  return fixture
}
