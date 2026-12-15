/** Electrical test subset, not a complete regulator design.
 * DRC land pattern: https://www.ti.com/lit/ds/symlink/tps63001.pdf
 */
export const regulatorBoard = `export default () => <board width={20} height={15} routingDisabled>
  <chip name="U1" footprint="vson10_p0.5_w2.8_grid3x3_pinw0.6_pinh0.24_ep1.65x2.4" manufacturerPartNumber="TPS63001DRCR" pinLabels={{ pin1: "VOUT", pin2: "L2", pin3: "PGND", pin4: "L1", pin5: "VIN", pin6: "EN", pin7: "PS_SYNC", pin8: "VINA", pin9: "GND", pin10: "FB", pin11: "EP" }} />
  <capacitor name="C_IN" footprint="0402" capacitance="4.7uF" connections={{ pin1: "U1.VIN", pin2: "U1.PGND" }} />
  <trace from="U1.VIN" to="U1.VINA" />
  <trace from="U1.GND" to="U1.PGND" />
  <trace from="U1.EP" to="U1.PGND" />
  <trace from="U1.FB" to="U1.VOUT" />
  OUTPUT_CAPACITOR
</board>`
export const populatedOutputCapacitor =
  '<capacitor name="C_OUT" footprint="0402" capacitance="15uF" connections={{ pin1: "U1.VOUT", pin2: "U1.PGND" }} />'
