import { compile } from "./compiler.js";
import { run } from "./runtime.js";
import { init } from "./ui.js";

export function execute(source, options) {
    const compiled = compile(source);
    if (!compiled.ok) {
        return compiled;
    }
    return run(compiled.program, options);
}

export { compile, run, init };

if (typeof document !== "undefined") {
    const boot = () => {
        if (document.querySelector("#cfast-code")) {
            init();
        }
    };
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
}
