/** Electrical test subset with physical footprints, not a complete regulator design. */
export const regulatorBoard = `export default () => <board width={20} height={15} routingDisabled>
  <chip name="U1" footprint="soic8" manufacturerPartNumber="TPS63001DRCR" pinLabels={{ pin1: "VOUT", pin3: "PGND", pin5: "VIN", pin8: "VINA" }} />
  <capacitor name="C_IN" footprint="0402" capacitance="4.7uF" connections={{ pin1: "U1.VIN", pin2: "U1.PGND" }} />
  <trace from="U1.VIN" to="U1.VINA" />
  OUTPUT_CAPACITOR
</board>`
export const populatedOutputCapacitor =
  '<capacitor name="C_OUT" footprint="0402" capacitance="15uF" connections={{ pin1: "U1.VOUT", pin2: "U1.PGND" }} />'
