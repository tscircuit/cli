import type { AnyCircuitElement, PcbBoard } from "circuit-json"

export const getStackups = (circuitJson: AnyCircuitElement[]) => {
  const boardIds = new Set(
    circuitJson
      .filter((element) => element.type === "pcb_stackup")
      .map((stackup) => stackup.pcb_board_id),
  )
  return circuitJson
    .filter(
      (element): element is PcbBoard =>
        element.type === "pcb_board" && boardIds.has(element.pcb_board_id),
    )
    .map((board, index) => {
      const stem = board.pcb_board_id
        .replace(/\.svg$/i, "")
        .replace(/[^a-zA-Z0-9_.-]+/g, "-")
        .replace(/^\.+|\.+$/g, "")
      return { board, fileName: `${stem || `stackup-${index + 1}`}.svg` }
    })
}

export const selectStackups = (
  circuitJson: AnyCircuitElement[],
  selector?: string,
) => {
  const stackups = getStackups(circuitJson)
  const selected = selector
    ? stackups.filter(
        ({ board, fileName }) =>
          board.pcb_board_id === selector || fileName === selector,
      )
    : stackups
  if (selector && selected.length !== 1) {
    throw new Error(
      selected.length
        ? `Stackup "${selector}" is ambiguous. Use a unique PCB board ID.`
        : `Stackup "${selector}" not found. Available stackups: ${stackups.map(({ board }) => board.pcb_board_id).join(", ") || "none"}.`,
    )
  }
  const names = selected.map(({ fileName }) => fileName.toLowerCase())
  if (new Set(names).size !== names.length)
    throw new Error("Stackup filenames collide. Use unique PCB board IDs.")
  return selected
}

export const renderStackups = async (
  circuitJson: AnyCircuitElement[],
  selector?: string,
) => {
  const stackups = selectStackups(circuitJson, selector)
  if (!stackups.length) return []
  const { convertCircuitJsonToPcbStackupSvg } = await import("circuit-to-svg")
  return stackups.map(({ board, fileName }) => ({
    fileName,
    svg: convertCircuitJsonToPcbStackupSvg(circuitJson, {
      pcbBoardId: board.pcb_board_id,
      shouldInferStackup: false,
    }),
  }))
}
