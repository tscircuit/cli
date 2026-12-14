# Automatic firmware compatibility regressions

The unedited pedometer Circuit JSON comes from the existing converter's frozen seveibar/pedometer v0.4.4 regression. Original generated JSON SHA-256: 3b28a9019b563bf05aca27cb6d14229b99ab670beeb6243a9e3d16500873205d. Full source provenance: https://github.com/tscircuit/circuit-json-to-sysconfig/tree/538fe042e03b466565e693c89cff42b2bca0363b/tests/fixtures/pedometer . This is not Alan's original board.

The TPS63001 API payload is generated from [datasheet-database's reviewed TPS63001DRCR pin table](https://github.com/tscircuit/datasheet-database/tree/6d3e09e5c09042132533749b127e3316f3bd3477) and requirement metadata. Datasheet: https://www.ti.com/lit/ds/symlink/tps63001.pdf section 8.2.2.3. Nominal recommendations remain recommendations. The tests check presence/connectivity, not effective capacitance, transient response or physical PCB placement. The source board carries no manual requirement flags.

The configured CC2340 electrical fixture is copied unchanged from the same converter commit, `tests/fixtures/derived-cc2340/circuit.json`. It exercises existing GPIO/I2C choices without a separate request. The regulator TSX is an electrical test subset with placeholder footprints, not a production regulator reference design.

The TPS63020 API payload comes from the same reviewed database records. Its regression checks the PGND exposed pad through supplier numbering and renamed project signals. Both payloads preserve nominal recommendations without introducing hard limits.
