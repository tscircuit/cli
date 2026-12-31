import { z } from "zod"

export const pcbViewportSchema = z
  .object({
    minX: z.number().finite(),
    minY: z.number().finite(),
    maxX: z.number().finite(),
    maxY: z.number().finite(),
  })
  .refine(
    (viewport) =>
      viewport.maxX > viewport.minX && viewport.maxY > viewport.minY,
    {
      message: "Viewport requires maxX > minX and maxY > minY",
    },
  )

export const pcbSnapshotSettingsSchema = z.object({
  layer: z.enum(["top", "bottom"]).optional(),
  xRayNets: z.array(z.string().min(1)).optional(),
  hiddenLayerOpacity: z.number().min(0).max(1).optional(),
  showCourtyards: z.boolean().optional(),
  showPcbNotes: z.boolean().optional(),
  showFabricationNotes: z.boolean().optional(),
  showPinNumbers: z.boolean().optional(),
  focus: z.string().min(1).optional(),
  padding: z.number().min(0).optional(),
  viewport: pcbViewportSchema.optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  pxPerMm: z.number().positive().optional(),
  highlightComponents: z.array(z.string().min(1)).optional(),
})

export const kicadPcmSettingsSchema = z.object({
  schemaVersion: z
    .union([z.literal("auto"), z.literal(1), z.literal(2)])
    .optional(),
  license: z.string().trim().min(1).optional(),
})

export type PcbSnapshotSettings = z.infer<typeof pcbSnapshotSettingsSchema>

export const extraRunFrameTabSchema = z.object({
  tabName: z.string().trim().min(1),
  iframeUrl: z
    .string()
    .url()
    .refine((url) => /^https?:\/\//i.test(url), {
      message: "Extra RunFrame tabs require an HTTP or HTTPS URL",
    })
    .refine(
      (url) => {
        try {
          const parsed = new URL(url)
          return !parsed.username && !parsed.password
        } catch {
          return false
        }
      },
      {
        message: "Extra RunFrame tab URLs must not include credentials",
      },
    ),
  mainComponentPath: z.string().trim().min(1).optional(),
})

export const projectConfigSchema = z.object({
  mainEntrypoint: z.string().optional(),
  libraryEntrypoint: z.string().optional(),
  previewComponentPath: z.string().optional(),
  siteDefaultComponentPath: z.string().optional(),
  extraRunFrameTabs: z.array(extraRunFrameTabSchema).optional(),
  ignoredFiles: z.array(z.string()).optional(),
  includeBoardFiles: z.array(z.string()).optional(),
  snapshotsDir: z.string().optional(),
  pcbSnapshotSettings: pcbSnapshotSettingsSchema.optional(),
  prebuildCommand: z.string().optional(),
  buildCommand: z.string().optional(),
  kicadProjectEntrypointPath: z.string().optional(),
  kicadLibraryEntrypointPath: z.string().optional(),
  kicadLibraryName: z.string().optional(),
  kicadPcm: kicadPcmSettingsSchema.optional(),
  alwaysUseLatestTscircuitOnCloud: z.boolean().optional(),
  useCloudAutorouting: z.boolean().optional(),
  build: z
    .object({
      circuitJson: z.boolean().optional(),
      kicadProject: z.boolean().optional(),
      kicadLibrary: z.boolean().optional(),
      kicadPcm: z.boolean().optional(),
      previewImages: z.boolean().optional(),
      drawings: z.boolean().optional(),
      drawing: z.string().optional(),
      glbs: z.boolean().optional(),
      step: z.boolean().optional(),
      workerTimeoutMs: z.number().int().positive().optional(),
      routingDisabled: z.boolean().optional(),
      typescriptLibrary: z.boolean().optional(),
    })
    .optional(),
})

export type TscircuitProjectConfigInput = z.input<typeof projectConfigSchema>
export type TscircuitProjectConfig = z.infer<typeof projectConfigSchema>
