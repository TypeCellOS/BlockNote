export * from "./weavon.mjs";

export function bundledWasmUrl() {
  return new URL("./weavon_wasm.wasm", import.meta.url);
}
