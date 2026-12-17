import { readFileSync } from "node:fs";
import vm from "node:vm";

// Model.js is a QML JS file, not a module, so run it in a sandbox and read its globals.
export function loadModel() {
  const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  const context = vm.createContext({});
  vm.runInContext(source, context, { filename: "index.js" });
  return context;
}
