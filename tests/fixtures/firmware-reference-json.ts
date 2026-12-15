import type { AnyCircuitElement } from "circuit-json"

export function firmwareReferenceJson(): AnyCircuitElement[] {
  return [
    {
      type: "source_component",
      ftype: "simple_chip",
      name: "U1",
      source_component_id: "source_component_mcu",
      manufacturer_part_number: "MSPM0G3507",
    },
    {
      type: "source_port",
      name: "VREF",
      source_component_id: "source_component_mcu",
      source_port_id: "source_port_vref",
      should_have_decoupling_capacitor: true,
    },
    {
      type: "source_port",
      name: "VSS",
      source_component_id: "source_component_mcu",
      source_port_id: "source_port_ground",
      requires_ground: true,
    },
  ]
}
