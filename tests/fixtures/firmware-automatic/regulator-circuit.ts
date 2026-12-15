import type { AnyCircuitElement } from "circuit-json"

/** Electrical source subset: no project requirement flags or custom firmware configuration. */
export function regulatorCircuit(): AnyCircuitElement[] {
  return [
    {
      type: "source_component",
      ftype: "simple_chip",
      source_component_id: "reg",
      name: "U1",
      manufacturer_part_number: "TPS63001DRCR",
    },
    {
      type: "source_port",
      source_port_id: "out",
      source_component_id: "reg",
      name: "VOUT",
      pin_number: 1,
    },
    {
      type: "source_port",
      source_port_id: "gnd",
      source_component_id: "reg",
      name: "PGND",
      pin_number: 3,
    },
    {
      type: "source_port",
      source_port_id: "vin",
      source_component_id: "reg",
      name: "VIN",
      pin_number: 5,
    },
    {
      type: "source_port",
      source_port_id: "vina",
      source_component_id: "reg",
      name: "VINA",
      pin_number: 8,
    },
    {
      type: "source_component",
      ftype: "simple_capacitor",
      source_component_id: "input_cap",
      name: "C_IN",
      capacitance: 4.7e-6,
    },
    {
      type: "source_port",
      source_port_id: "input_cap1",
      source_component_id: "input_cap",
      name: "pin1",
      pin_number: 1,
    },
    {
      type: "source_port",
      source_port_id: "input_cap2",
      source_component_id: "input_cap",
      name: "pin2",
      pin_number: 2,
    },
    {
      type: "source_trace",
      source_trace_id: "to_vin",
      connected_source_port_ids: ["vin", "vina", "input_cap1"],
      connected_source_net_ids: [],
    },
    {
      type: "source_trace",
      source_trace_id: "input_to_gnd",
      connected_source_port_ids: ["gnd", "input_cap2"],
      connected_source_net_ids: [],
    },
  ]
}
export function outputCapacitor(): AnyCircuitElement[] {
  return [
    {
      type: "source_component",
      ftype: "simple_capacitor",
      source_component_id: "cap",
      name: "C_OUT",
      capacitance: 15e-6,
    },
    {
      type: "source_port",
      source_port_id: "cap1",
      source_component_id: "cap",
      name: "pin1",
      pin_number: 1,
    },
    {
      type: "source_port",
      source_port_id: "cap2",
      source_component_id: "cap",
      name: "pin2",
      pin_number: 2,
    },
    {
      type: "source_trace",
      source_trace_id: "to_out",
      connected_source_port_ids: ["out", "cap1"],
      connected_source_net_ids: [],
    },
    {
      type: "source_trace",
      source_trace_id: "to_gnd",
      connected_source_port_ids: ["gnd", "cap2"],
      connected_source_net_ids: [],
    },
  ]
}
