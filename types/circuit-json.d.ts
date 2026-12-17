import "circuit-json"

// circuit-json 0.0.572 uses an interface for this record, so TypeScript
// cannot infer its index signature. Remove after tscircuit/circuit-json#1108.
declare module "circuit-json" {
  interface DatasheetDocument extends Record<string, unknown> {}
}
