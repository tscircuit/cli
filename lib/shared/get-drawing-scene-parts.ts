import { buildSubtree } from "@tscircuit/circuit-json-util"
import type { DrawingScenePart } from "@tscircuit/circuit-json-to-drawing"
import type { AnyCircuitElement } from "circuit-json"
import { loadDrawingGltf } from "./load-drawing-gltf"

/**
 * Placed geometry of every CAD component and every board, each under its own
 * id, so a drawing can label, hide or move one part.
 */
export const getDrawingSceneParts = async (
  geometry: AnyCircuitElement[],
): Promise<DrawingScenePart[]> => {
  const { createSceneFromGLTF } = await import("poppygl")
  const parts: DrawingScenePart[] = []

  const { gltf, resources } = await loadDrawingGltf(geometry)
  for (const nodeIndex of gltf.scenes[gltf.scene ?? 0].nodes) {
    const source_component_id =
      gltf.nodes[nodeIndex].extras?.tscircuit?.source_component_id
    if (!source_component_id) continue
    const { drawCalls } = createSceneFromGLTF(
      { ...gltf, scene: 0, scenes: [{ nodes: [nodeIndex] }] },
      resources,
    )
    parts.push({ source_component_id, drawCalls })
  }

  // glTF nodes of a board carry no id, so each board is converted on its own.
  // Without its CAD components a board no longer says whether it is folded.
  const foldPcbs = geometry.some(
    (e) => e.type === "cad_component" && e.is_on_folded_board === true,
  )
  // Groups are kept to find the nested subcircuits of a board. Other elements,
  // such as a cable, can link two boards and would mix up their drills.
  const pcbGeometry = geometry.filter(
    (e) =>
      e.type === "source_group" ||
      (e.type.startsWith("pcb_") && e.type !== "pcb_panel"),
  )
  for (const board of pcbGeometry.filter((e) => e.type === "pcb_board")) {
    const boardGeometry = buildSubtree(pcbGeometry, {
      subcircuit_id: board.subcircuit_id,
    }).filter(
      (e) =>
        !("pcb_board_id" in e && e.pcb_board_id) ||
        e.pcb_board_id === board.pcb_board_id,
    )
    const { gltf, resources } = await loadDrawingGltf(boardGeometry, {
      foldPcbs,
    })
    const { drawCalls } = createSceneFromGLTF(gltf, resources)
    parts.push({ pcb_board_id: board.pcb_board_id, drawCalls })
  }
  return parts
}
