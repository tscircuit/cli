import fs from "node:fs"
import type http from "node:http"
import path from "node:path"
import * as chokidar from "chokidar"
import Debug from "debug"
import kleur from "kleur"
import ky, { TimeoutError } from "ky"
import { setSessionToken } from "lib/cli-config"
import {
  getAllNodeModuleFilePaths,
  getNodeModulePackageNameFromRelativePath,
  getTscircuitProvidedDependencies,
} from "lib/dependency-analysis/getNodeModuleDependencies"
import type {
  FileDeletedEvent,
  FileUpdatedEvent,
} from "lib/file-server/FileServerEvent"
import type { FileServerRoutes } from "lib/file-server/FileServerRoutes"
import { loadProjectConfig } from "lib/project-config"
import { EventsWatcher } from "lib/server/EventsWatcher"
import { createHttpServer } from "lib/server/createHttpServer"
import { addPackage } from "lib/shared/add-package"
import { pushSnippet } from "lib/shared/push-snippet"
import { shouldIgnorePath } from "lib/shared/should-ignore-path"
import type { TypedKyInstance } from "typed-ky"
import { CoalescedFileSync } from "./coalesced-file-sync"
import { getPackageFilePaths } from "./get-package-file-paths"
import { prepareDevTextFilePayload } from "./prepare-dev-file-payload"

const debug = Debug("tscircuit:devserver")

const BINARY_FILE_EXTENSIONS = new Set([".glb", ".png", ".jpeg", ".jpg"])
const CONFIG_MODULE_FILENAMES = ["tscircuit.config.ts", "tscircuit.config.js"]
const CIRCUIT_JSON_ID_PATTERN =
  /\b(?:source|pcb|schematic|subcircuit|cad|simulation)_[a-z0-9_]*_\d+\b/gi

const normalizeServerRelativePath = (filePath: string): string =>
  filePath.replace(/\\/g, "/").replace(/^(?:\.\/)+/, "")

export const formatAutorouterDebugEvent = (
  event: Record<string, unknown>,
): string => {
  const parts = [
    typeof event.componentDisplayName === "string"
      ? `component=${event.componentDisplayName}`
      : null,
    typeof event.phaseName === "string"
      ? `autorouter_phase=${event.phaseName}`
      : null,
    typeof event.phase === "string" ? `phase=${event.phase}` : null,
    typeof event.solverName === "string" ? `solver=${event.solverName}` : null,
    typeof event.connectionCount === "number"
      ? `connections=${event.connectionCount}`
      : null,
    typeof event.obstacleCount === "number"
      ? `obstacles=${event.obstacleCount}`
      : null,
    typeof event.steps === "number" ? `steps=${event.steps}` : null,
    typeof event.iteration === "number" ? `iteration=${event.iteration}` : null,
    typeof event.progress === "number"
      ? `progress=${Math.round(event.progress * 100)}%`
      : null,
    typeof event.iterationsPerSecond === "number"
      ? `iterations_per_second=${Math.round(event.iterationsPerSecond)}`
      : null,
    typeof event.elapsedMs === "number"
      ? `elapsed=${Math.round(event.elapsedMs)}ms`
      : null,
  ].filter((part): part is string => part !== null)

  const error = event.error
  const errorMessage =
    error && typeof error === "object" && "message" in error
      ? (error as { message?: unknown }).message
      : typeof error === "string"
        ? error
        : null
  if (typeof errorMessage === "string") {
    parts.push(
      `error=${errorMessage.replace(CIRCUIT_JSON_ID_PATTERN, "internal element")}`,
    )
  }

  const eventType =
    typeof event.event_type === "string" ? event.event_type : "autorouting"
  return `[autorouter] ${eventType}${parts.length > 0 ? ` ${parts.join(" ")}` : ""}`
}

type FileUploadPayload =
  | {
      text_content: string
    }
  | {
      binary_content: Buffer
    }

export class DevServer {
  port: number
  /**
   * The path to a component that exports a <board /> or <group /> component
   */
  componentFilePath: string

  projectDir: string
  /** Paths or directory names to ignore when syncing files */
  ignoredFiles: string[]

  /** Whether to enable the KiCad PCM proxy server */
  kicadPcm: boolean
  jscdnDir?: string
  autorouterDebug: boolean
  autorouterPhase?: string

  /**
   * The HTTP server that hosts the file server and event bus. You can use
   * fsKy to communicate with the file server/event bus
   */
  httpServer?: http.Server
  /**
   * Watches for events on the event bus by polling `api/events/list`
   */
  eventsWatcher?: EventsWatcher
  /**
   * A ky instance that can be used to communicate with the file server and
   * event bus
   */
  fsKy: TypedKyInstance<keyof FileServerRoutes, FileServerRoutes>
  /**
   * A chokidar instance that watches the project directory for file changes
   */
  filesystemWatcher?: chokidar.FSWatcher

  /**
   * Cache of node_modules that have already been uploaded to avoid re-uploading
   */
  private uploadedNodeModules: Set<string> = new Set()
  private importedTscircuitPackages = new Map<string, string>()
  private transformedServerFilePaths = new Set<string>()
  private autorouterPhaseReached = false
  private syncedContents = new Map<string, Buffer>()
  private fileSync = new CoalescedFileSync(
    async (filePath) => {
      try {
        if (fs.statSync(filePath).isFile()) {
          await this.handleFileChangedOnFilesystem(filePath)
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
        await this.handleFileRemovedFromFilesystem(filePath)
      }
    },
    (filePath, error) => console.error(`Failed to sync ${filePath}:`, error),
  )

  constructor({
    port,
    componentFilePath,
    projectDir,
    kicadPcm,
    jscdnDir,
    autorouterDebug,
    autorouterPhase,
  }: {
    port: number
    componentFilePath: string
    projectDir?: string
    kicadPcm?: boolean
    jscdnDir?: string
    autorouterDebug?: boolean
    autorouterPhase?: string
  }) {
    this.port = port
    this.componentFilePath = componentFilePath
    this.projectDir = projectDir ?? path.dirname(componentFilePath)
    this.kicadPcm = kicadPcm ?? false
    this.jscdnDir = jscdnDir
    this.autorouterDebug = autorouterDebug ?? false
    this.autorouterPhase = autorouterPhase?.trim() || undefined
    const projectConfig = loadProjectConfig(this.projectDir)
    this.ignoredFiles = projectConfig?.ignoredFiles ?? []
    this.fsKy = ky.create({
      prefixUrl: `http://localhost:${port}`,
    }) as any
  }

  async start() {
    const { server } = await createHttpServer({
      port: this.port,
      defaultMainComponentPath: path.relative(
        this.projectDir,
        this.componentFilePath,
      ),
      kicadPcm: this.kicadPcm,
      jscdnDir: this.jscdnDir,
      projectDir: this.projectDir,
      entryFile: this.componentFilePath,
    })
    this.httpServer = server

    this.eventsWatcher = new EventsWatcher(`http://localhost:${this.port}`)
    this.eventsWatcher.start()

    this.eventsWatcher.on(
      "FILE_UPDATED",
      this.handleFileUpdatedEventFromServer.bind(this),
    )

    this.eventsWatcher.on(
      "FILE_DELETED",
      this.handleFileDeletedEventFromServer.bind(this),
    )

    this.eventsWatcher.on(
      "REQUEST_TO_SAVE_SNIPPET",
      this.saveSnippet.bind(this),
    )

    this.eventsWatcher.on("INSTALL_PACKAGE", (event) =>
      this.handleInstallPackage(event.full_package_name),
    )

    this.eventsWatcher.on("TOKEN_UPDATED", (event) =>
      this.handleTokenUpdated(event.registry_token),
    )

    if (this.autorouterDebug) {
      this.eventsWatcher.on("*", (event) => {
        if (!String(event.event_type).startsWith("autorouting:")) return
        if (this.autorouterPhaseReached) return
        console.log(kleur.cyan(formatAutorouterDebugEvent(event)))
        if (
          event.event_type === "autorouting:end" &&
          event.phaseName === this.autorouterPhase &&
          (event.phaseStageIndex === undefined ||
            event.phaseStageCount === undefined ||
            event.phaseStageIndex >= event.phaseStageCount - 1)
        ) {
          this.autorouterPhaseReached = true
        }
      })
    }

    this.filesystemWatcher = chokidar.watch(this.projectDir, {
      persistent: true,
      ignoreInitial: true,
      // Fold editor unlink/recreate saves into a change before batching saves.
      atomic: 100,
      ignored: (p) =>
        path.resolve(p) === process.execPath ||
        shouldIgnorePath(path.relative(this.projectDir, p), this.ignoredFiles),
    })

    this.filesystemWatcher.on("change", (filePath) =>
      this.fileSync.enqueue(filePath),
    )
    this.filesystemWatcher.on("add", (filePath) =>
      this.fileSync.enqueue(filePath),
    )
    this.filesystemWatcher.on("unlink", (filePath) =>
      this.fileSync.enqueue(filePath),
    )
    this.filesystemWatcher.on("unlinkDir", (filePath) =>
      this.fileSync.enqueue(filePath),
    )
    this.filesystemWatcher.on("rename", (oldPath, newPath) =>
      this.handleFileRename(oldPath, newPath),
    )

    await this.upsertInitialFiles()
  }

  async handleFileUpdatedEventFromServer(ev: FileUpdatedEvent) {
    if (ev.initiator === "filesystem_change") return
    const normalizedEventPath = normalizeServerRelativePath(ev.file_path)
    if (
      normalizedEventPath === "node_modules" ||
      normalizedEventPath.startsWith("node_modules/") ||
      this.transformedServerFilePaths.has(normalizedEventPath)
    ) {
      debug(
        `Skipping filesystem write-back for dev-only file payload: ${ev.file_path}`,
      )
      return
    }
    this.autorouterPhaseReached = false

    const { file } = await this.fsKy
      .get("api/files/get", {
        searchParams: { file_path: ev.file_path },
      })
      .json()

    // Create directory structure if it doesn't exist
    const fullPath = path.join(this.projectDir, ev.file_path)
    const dirPath = path.dirname(fullPath)
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true })
    }

    if (file.binary_content_b64) {
      const decodedContent = Buffer.from(file.binary_content_b64, "base64")
      fs.writeFileSync(fullPath, decodedContent)
      this.syncedContents.set(ev.file_path, decodedContent)
    } else {
      fs.writeFileSync(fullPath, file.text_content ?? "", "utf-8")
      this.syncedContents.set(
        ev.file_path,
        Buffer.from(file.text_content ?? "", "utf-8"),
      )
    }
  }

  async handleFileDeletedEventFromServer(ev: FileDeletedEvent) {
    const fullPath = path.join(this.projectDir, ev.file_path)

    if (fs.existsSync(fullPath)) {
      debug(`Deleting file ${ev.file_path} from filesystem`)
      fs.unlinkSync(fullPath)
    }
  }

  async handleFileChangedOnFilesystem(absoluteFilePath: string) {
    const relativeFilePath = path.relative(this.projectDir, absoluteFilePath)
    // We've temporarily disabled upserting manual edits from filesystem changes
    // because it can be edited by the browser
    if (relativeFilePath.includes("manual-edits.json")) return
    // Skip files inside the .git directory
    if (shouldIgnorePath(relativeFilePath, this.ignoredFiles)) return
    this.autorouterPhaseReached = false

    const rawDiskContent = fs.readFileSync(absoluteFilePath)
    const previous = this.syncedContents.get(relativeFilePath)
    if (previous?.equals(rawDiskContent)) return

    // Make newly imported local dependencies available before publishing source.
    await this.checkAndUploadNewNodeModules(absoluteFilePath)

    const { payload, rawContent, transformed } = this.createFileUploadPayload(
      absoluteFilePath,
      relativeFilePath,
    )

    console.log(kleur.green(`Saving: ${relativeFilePath}`))
    await this.postFileUpsert({
      filePath: relativeFilePath,
      initiator: "filesystem_change",
      filePayload: payload,
      rawContent,
      transformed,
    })
  }

  /**
   * Checks if a file change introduces new local node_modules dependencies and uploads them
   *
   * This method is called when a file changes on the filesystem. It analyzes the file
   * for new imports from local packages (yalc/file: protocol) and uploads any new files
   * from those packages that haven't been uploaded yet.
   *
   * Only applies to TypeScript/JavaScript files, as they're the only files that can have imports.
   */
  private async checkAndUploadNewNodeModules(filePath: string) {
    const ext = path.extname(filePath).toLowerCase()
    const isSourceFile = [".ts", ".tsx", ".js", ".jsx", ".mjs"].includes(ext)

    if (!isSourceFile) return

    try {
      const nodeModuleFiles = getAllNodeModuleFilePaths(
        filePath,
        this.projectDir,
      )

      // Filter to only files that haven't been uploaded yet
      const newFiles = nodeModuleFiles.filter((file) => {
        const relativePath = path.relative(this.projectDir, file)
        return !this.uploadedNodeModules.has(relativePath)
      })

      if (newFiles.length === 0) return

      console.log(
        kleur.blue(`Uploading ${newFiles.length} new node_modules files...`),
      )

      const addedTscircuitPackages =
        this.recordImportedTscircuitPackages(newFiles)
      await this.uploadNodeModuleFiles(newFiles)
      if (addedTscircuitPackages) {
        await this.reupsertPackageJsonIfPresent()
      }

      console.log(kleur.green("New node modules uploaded"))
    } catch (error) {
      debug("Error checking for new node modules:", error)
    }
  }

  async handleFileRemovedFromFilesystem(absoluteFilePath: string) {
    const relativeFilePath = path.relative(this.projectDir, absoluteFilePath)

    if (shouldIgnorePath(relativeFilePath, this.ignoredFiles)) return
    this.autorouterPhaseReached = false

    // Check if the path is empty or just whitespace
    if (!relativeFilePath || relativeFilePath.trim() === "") {
      debug("Skipping delete for empty file path")
      return
    }

    debug(`Deleting file ${relativeFilePath} from server`)

    // Use a wrapper function to handle potential connection errors
    const deleteFile = async () => {
      return await this.fsKy
        .post("api/files/delete", {
          json: {
            file_path: relativeFilePath,
            initiator: "filesystem_change",
          },
          throwHttpErrors: false,
          timeout: 5000, // Add timeout to prevent hanging
          retry: {
            limit: 3,
            methods: ["POST"],
            statusCodes: [408, 413, 429, 500, 502, 503, 504],
          },
        })
        .json()
    }

    // Use Promise.resolve to handle network errors without try/catch
    const response = await Promise.resolve(deleteFile()).catch((error) => {
      console.error(
        `Network error deleting ${relativeFilePath}: ${error instanceof Error ? error.message : String(error)}`,
      )
      return { error: "Connection error" }
    })

    if (response?.error) {
      // Don't treat "file not found" as a fatal error, just log it as debug
      if (response.error.includes("File not found")) {
        debug(`File not found: ${relativeFilePath}`)
      } else {
        console.error(
          `Failed to delete file ${relativeFilePath}: ${response.error}`,
        )
      }
      return
    }

    debug(`Successfully deleted file ${relativeFilePath} from server`)
    this.syncedContents.delete(relativeFilePath)
    this.transformedServerFilePaths.delete(
      normalizeServerRelativePath(relativeFilePath),
    )
  }
  async handleFileRename(oldPath: string, newPath: string) {
    const oldRelativePath = path.relative(this.projectDir, oldPath)
    const newRelativePath = path.relative(this.projectDir, newPath)

    if (
      shouldIgnorePath(oldRelativePath, this.ignoredFiles) ||
      shouldIgnorePath(newRelativePath, this.ignoredFiles)
    )
      return
    // First delete the old file from the file server
    await this.handleFileRemovedFromFilesystem(oldPath)

    await this.checkAndUploadNewNodeModules(newPath)

    // Then upsert the new file
    const { payload, rawContent, transformed } = this.createFileUploadPayload(
      newPath,
      newRelativePath,
    )
    await this.postFileUpsert({
      filePath: newRelativePath,
      initiator: "filesystem_change",
      filePayload: payload,
      rawContent,
      transformed,
    })

    debug(`File renamed from ${oldRelativePath} to ${newRelativePath}`)
  }

  async upsertInitialFiles() {
    await this.fsKy.post("api/events/reset", {
      json: {},
    })

    const filePaths = getPackageFilePaths(this.projectDir, this.ignoredFiles)
    const initialNodeModuleFiles = this.collectInitialNodeModuleFiles()

    for (const filePath of filePaths) {
      const relativeFilePath = path.relative(this.projectDir, filePath)
      const { payload, rawContent, transformed } = this.createFileUploadPayload(
        filePath,
        relativeFilePath,
      )
      await this.postFileUpsert({
        filePath: relativeFilePath,
        initiator: "filesystem_change",
        filePayload: payload,
        rawContent,
        transformed,
      })
    }

    await this.uploadInitialNodeModules(initialNodeModuleFiles)

    await this.fsKy.post("api/events/create", {
      json: {
        event_type: "INITIAL_FILES_UPLOADED",
        file_count: filePaths.length,
      },
      throwHttpErrors: false,
    })
  }

  private collectInitialNodeModuleFiles(): string[] {
    try {
      console.log(kleur.blue("Analyzing node_modules dependencies..."))
      const nodeModuleFiles = Array.from(
        new Set(
          this.getInitialNodeModuleDependencyEntryFiles().flatMap(
            (entryFilePath) =>
              getAllNodeModuleFilePaths(entryFilePath, this.projectDir),
          ),
        ),
      )
      this.recordImportedTscircuitPackages(nodeModuleFiles)

      console.log(
        kleur.blue(
          `Found ${nodeModuleFiles.length} node_modules files to upload`,
        ),
      )

      return nodeModuleFiles
    } catch (error) {
      console.warn(
        kleur.yellow("Warning: Failed to analyze some node_modules files:"),
        error,
      )
      return []
    }
  }

  private async uploadInitialNodeModules(nodeModuleFiles: string[]) {
    try {
      if (nodeModuleFiles.length > 0) {
        await this.uploadNodeModuleFiles(nodeModuleFiles)
      }

      console.log(kleur.green("Node modules uploaded successfully"))
    } catch (error) {
      console.warn(
        kleur.yellow("Warning: Failed to upload some node_modules files:"),
        error,
      )
    }
  }

  private recordImportedTscircuitPackages(nodeModuleFiles: string[]): boolean {
    const providedDeps = getTscircuitProvidedDependencies(this.projectDir)
    if (providedDeps.size === 0) return false

    let added = false
    for (const file of nodeModuleFiles) {
      const relativePath = path.relative(this.projectDir, file)
      const pkgName = getNodeModulePackageNameFromRelativePath(relativePath)
      if (!pkgName || this.importedTscircuitPackages.has(pkgName)) continue
      const version = providedDeps.get(pkgName)
      if (version) {
        this.importedTscircuitPackages.set(pkgName, version)
        added = true
      }
    }

    return added
  }

  private async reupsertPackageJsonIfPresent() {
    const packageJsonPath = path.join(this.projectDir, "package.json")
    if (!fs.existsSync(packageJsonPath)) return

    const { payload, rawContent, transformed } = this.createFileUploadPayload(
      packageJsonPath,
      "package.json",
    )
    await this.postFileUpsert({
      filePath: "package.json",
      initiator: "filesystem_change",
      filePayload: payload,
      rawContent,
      transformed,
    })
  }

  /**
   * Uploads a list of node_modules files to the file server
   *
   * @param files - Array of absolute file paths to upload
   */
  private async uploadNodeModuleFiles(files: string[]) {
    for (const nodeModuleFile of files) {
      const relativeFilePath = path.relative(this.projectDir, nodeModuleFile)

      // Mark as uploaded to prevent duplicate uploads
      this.uploadedNodeModules.add(relativeFilePath)

      const { payload, rawContent, transformed } = this.createFileUploadPayload(
        nodeModuleFile,
        relativeFilePath,
      )

      await this.postFileUpsert({
        filePath: relativeFilePath,
        initiator: "filesystem_change",
        filePayload: payload,
        rawContent,
        transformed,
      })
    }
  }

  private async postFileUpsert({
    filePath,
    initiator,
    filePayload,
    rawContent,
    transformed = false,
  }: {
    filePath: string
    initiator: "filesystem_change"
    filePayload: FileUploadPayload
    rawContent: Buffer
    transformed?: boolean
  }) {
    try {
      const normalizedPath = normalizeServerRelativePath(filePath)
      if (transformed) {
        this.transformedServerFilePaths.add(normalizedPath)
      } else {
        this.transformedServerFilePaths.delete(normalizedPath)
      }

      if ("binary_content" in filePayload) {
        await this.postBinaryFileUpsertMultipart({
          filePath,
          initiator,
          binaryContent: filePayload.binary_content,
        })
        this.syncedContents.set(filePath, rawContent)
        return
      }

      await this.fsKy.post("api/files/upsert", {
        json: {
          file_path: filePath,
          initiator,
          ...filePayload,
        },
      })
      this.syncedContents.set(filePath, rawContent)
    } catch (error) {
      this.logFileUpsertTimeout(error, filePath)
      throw error
    }
  }

  private getInitialNodeModuleDependencyEntryFiles() {
    const entryFiles = [this.componentFilePath]

    for (const configFileName of CONFIG_MODULE_FILENAMES) {
      const configPath = path.join(this.projectDir, configFileName)
      if (fs.existsSync(configPath)) {
        entryFiles.push(configPath)
      }
    }

    return entryFiles
  }

  private async postBinaryFileUpsertMultipart({
    filePath,
    initiator,
    binaryContent,
  }: {
    filePath: string
    initiator: "filesystem_change"
    binaryContent: Buffer
  }) {
    const formData = new FormData()
    formData.set("file_path", filePath)
    formData.set("initiator", initiator)
    const binaryBytes = Uint8Array.from(binaryContent)
    formData.set(
      "binary_file",
      new Blob([binaryBytes]),
      path.basename(filePath),
    )

    const response = await fetch(
      `http://localhost:${this.port}/api/files/upsert-multipart`,
      {
        method: "POST",
        body: formData,
      },
    )

    if (!response.ok) {
      const errorBody = await response.text()
      throw new Error(
        `Multipart upload failed for ${filePath}: ${response.status} ${response.statusText}${errorBody ? ` - ${errorBody}` : ""}`,
      )
    }
  }

  private logFileUpsertTimeout(error: unknown, filePath: string) {
    if (!(error instanceof TimeoutError)) return

    console.error(
      kleur.red(
        `Timeout while uploading "${filePath}" to the local file server.`,
      ),
    )
    console.error(
      kleur.yellow(
        `Additional info: the file server at http://localhost:${this.port}/api/files/upsert did not respond in time. Make sure the dev server started successfully, the port is not blocked, and try again.`,
      ),
    )
  }

  private async saveSnippet() {
    const postEvent = async (
      event: "FAILED_TO_SAVE_SNIPPET" | "SNIPPET_SAVED",
      message?: string,
    ) =>
      this.fsKy.post("api/events/create", {
        json: { event_type: event, ...(message ? { message } : {}) },
        throwHttpErrors: false,
      })

    await pushSnippet({
      filePath: this.componentFilePath,
      onExit: () => {},
      onError: (e) => {
        console.error("Failed to save package:- ", e)
        postEvent("FAILED_TO_SAVE_SNIPPET", e)
      },
      onSuccess: (message: string) => {
        postEvent("SNIPPET_SAVED")
        console.log(message)
      },
    })
  }
  async stop() {
    this.eventsWatcher?.stop()
    await this.filesystemWatcher?.close()
    await this.fileSync.stop()
    this.httpServer?.close()
  }

  private createFileUploadPayload(
    absoluteFilePath: string,
    relativeFilePath: string,
  ): {
    payload: FileUploadPayload
    rawContent: Buffer
    transformed: boolean
  } {
    const ext = path.extname(relativeFilePath).toLowerCase()

    if (BINARY_FILE_EXTENSIONS.has(ext)) {
      const fileBuffer = fs.readFileSync(absoluteFilePath)
      return {
        payload: { binary_content: fileBuffer },
        rawContent: fileBuffer,
        transformed: false,
      }
    }

    const rawTextContent = fs.readFileSync(absoluteFilePath, "utf-8")
    const prepared = prepareDevTextFilePayload({
      relativeFilePath,
      rawTextContent,
      importedTscircuitPackages: this.importedTscircuitPackages,
    })

    return {
      payload: { text_content: prepared.textContent },
      rawContent: Buffer.from(rawTextContent, "utf-8"),
      transformed: prepared.transformed,
    }
  }

  private async handleInstallPackage(full_package_name: string) {
    const postEvent = async (
      event: "PACKAGE_INSTALLED" | "PACKAGE_INSTALL_FAILED",
      message?: string,
    ) => {
      await this.fsKy.post("api/events/create", {
        json: { event_type: event, ...(message ? { message } : {}) },
        throwHttpErrors: false,
      })
    }

    try {
      console.log(`Installing package ${full_package_name} via DevServer...`)
      await addPackage(full_package_name, this.projectDir)

      console.log(
        `Package ${full_package_name} installed successfully via DevServer.`,
      )

      await postEvent("PACKAGE_INSTALLED")
    } catch (err) {
      console.error(`Failed to install ${full_package_name}:`, err)

      await postEvent(
        "PACKAGE_INSTALL_FAILED",
        err instanceof Error ? err.message : String(err),
      )
    }
  }

  private handleTokenUpdated(registry_token: string) {
    try {
      setSessionToken(registry_token)
      console.log(
        kleur.green("Session token overridden successfully via runframe"),
      )
    } catch (err) {
      console.error("Failed to update session token:", err)
    }
  }
}
