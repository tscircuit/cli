import { type Command, InvalidArgumentError } from "commander"
import * as fs from "node:fs"
import * as net from "node:net"
import * as path from "node:path"
import { parseAutorouterPhaseName } from "lib/shared/autorouter-diagnostics"
import { resolveDevTarget } from "./resolve-dev-target"
import kleur from "kleur"
import { DevServer } from "lib/dev/DevServer"
import { getVersion } from "lib/getVersion"

const isPortAvailable = (port: number): Promise<boolean> => {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once("error", () => resolve(false))
    server.once("listening", () => {
      server.close(() => resolve(true))
    })
    server.listen(port)
  })
}

const warnIfTsconfigMissingTscircuitType = (projectDir: string) => {
  const tsconfigPath = path.join(projectDir, "tsconfig.json")
  if (!fs.existsSync(tsconfigPath)) {
    return
  }

  try {
    const tsconfig = JSON.parse(fs.readFileSync(tsconfigPath, "utf-8"))
    const types = tsconfig?.compilerOptions?.types
    if (!Array.isArray(types) || !types.includes("tscircuit")) {
      console.warn(
        kleur.yellow(
          'Warning: "tscircuit" is missing from tsconfig.json compilerOptions.types. Add it (e.g. "types": ["tscircuit"]) to ensure CLI-provided types work correctly.',
        ),
      )
    }
  } catch {
    // ignore JSON parse errors here; other parts of the CLI will surface them if needed
  }
}

export const registerDev = (program: Command) => {
  program
    .command("dev")
    .description("Start development server for a package")
    .argument("[file]", "Path to the package file or directory")
    .option(
      "-p, --port <number>",
      "Port to run server on",
      (value) => {
        const port = /^\d+$/.test(value) ? Number(value) : NaN
        if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
          throw new InvalidArgumentError(
            "Port must be an integer between 1 and 65535",
          )
        }
        return port
      },
      3020,
    )
    .option("--kicad-pcm", "Enable KiCad PCM proxy server at /pcm/*")
    .option("--jscdn-dir <path>", "Serve prepared JS CDN packages at /jscdn/*")
    .option(
      "--autorouter-debug",
      "Log autorouting diagnostics emitted by the dev runframe",
    )
    .option(
      "--autorouter-phase <name>",
      "Log autorouting diagnostics through the named phase",
    )
    .option(
      "--autorouter-timeout <duration>",
      "Accepted for parity with build; dev autorouting timeouts are handled in the browser runframe",
    )
    .option(
      "--autorouter-debug-dir <path>",
      "Accepted for parity with build; dev debug artifacts are handled in the browser runframe",
    )
    .option(
      "--autorouter-dump-srj [mode]",
      "Accepted for parity with build; dev SRJ downloads are handled in the browser runframe",
    )
    .action(
      async (
        file: string,
        options: {
          port: number
          kicadPcm?: boolean
          jscdnDir?: string
          autorouterDebug?: boolean
          autorouterPhase?: string
          autorouterTimeout?: string
          autorouterDebugDir?: string
          autorouterDumpSrj?: string | boolean
        },
      ) => {
        let port = options.port
        const startTime = Date.now()

        while (!(await isPortAvailable(port))) {
          if (port >= 65535) {
            console.error(
              kleur.red(
                `Port ${port} is in use and no higher port is available (maximum port is 65535)`,
              ),
            )
            process.exitCode = 1
            return
          }
          console.log(
            kleur.gray(`Port ${port} is in use, trying port ${port + 1}...`),
          )
          port += 1
        }

        const target = await resolveDevTarget(file)
        if (!target) return

        const { absolutePath, projectDir } = target
        const autorouterPhase =
          options.autorouterPhase !== undefined
            ? parseAutorouterPhaseName(options.autorouterPhase)
            : undefined

        warnIfTsconfigMissingTscircuitType(projectDir)

        const server = new DevServer({
          port,
          componentFilePath: absolutePath,
          projectDir,
          kicadPcm: options.kicadPcm,
          jscdnDir: options.jscdnDir,
          autorouterDebug:
            options.autorouterDebug || autorouterPhase !== undefined,
          autorouterPhase,
        })

        await server.start()

        const timeToStart = Date.now() - startTime

        console.log(
          `\n\n  ${kleur.green(`@tscircuit/cli@${getVersion()}`)} ${kleur.gray("ready in")} ${kleur.white(`${Math.round(timeToStart)}ms`)}`,
        )
        console.log(
          `\n  ${kleur.bold("➜ Local:")}   ${kleur.underline(kleur.cyan(`http://localhost:${port}`))}${server.componentFilePath ? kleur.underline(kleur.cyan(`/#file=${encodeURIComponent(path.relative(process.cwd(), server.componentFilePath).replaceAll("\\", "/"))}`)) : ""}\n\n`,
        )
        console.log(
          kleur.gray(
            `Watching ${kleur.underline(server.projectDir.split("/").slice(-2).join("/")!)} for changes...`,
          ),
        )

        if (options.kicadPcm) {
          console.log(
            `\n  ${kleur.bold("➜ Auto-updating KiCad PCM Server:")} ${kleur.underline(kleur.cyan(`http://localhost:${port}/pcm/repository.json`))}\n`,
          )
        }

        if (
          options.autorouterTimeout ||
          options.autorouterDebugDir ||
          options.autorouterDumpSrj ||
          autorouterPhase
        ) {
          console.log(
            kleur.gray(
              "Autorouter timeout/debug artifact flags are fully supported by `tsci build`; `tsci dev` currently logs autorouting events emitted by runframe.",
            ),
          )
        }
      },
    )
}
