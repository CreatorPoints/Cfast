(function (global) {
    const Cfast = global.Cfast || (global.Cfast = {});

    function resolveElement(ref) {
        if (!ref) {
            return null;
        }
        if (typeof ref === "string") {
            return document.querySelector(ref);
        }
        return ref;
    }

    function init(options = {}) {
        const codeEl = resolveElement(options.code || "#cfast-code");
        const compileBtn = resolveElement(options.compileButton || "#cfast-compile");
        const runBtn = resolveElement(options.runButton || "#cfast-run");
        const outputEl = resolveElement(options.output || "#cfast-output");
        const statusEl = resolveElement(options.status || "#cfast-status");

        let compiled = null;

        function setStatus(text, isError) {
            if (!statusEl) {
                return;
            }
            statusEl.textContent = text;
            statusEl.dataset.state = isError ? "error" : "ok";
        }

        function setOutput(text) {
            if (!outputEl) {
                return;
            }
            outputEl.textContent = text;
        }

        function syncRunButton() {
            if (runBtn) {
                runBtn.disabled = !compiled;
            }
        }

        function handleCompile() {
            const source = codeEl ? codeEl.value : "";
            const result = Cfast.compile(source);
            if (!result.ok) {
                compiled = null;
                syncRunButton();
                setOutput("");
                setStatus(result.error, true);
                return result;
            }
            compiled = result.program;
            syncRunButton();
            setStatus("Compiled successfully.", false);
            return result;
        }

        function handleRun() {
            if (!compiled) {
                const msg = "Compile the code before running.";
                setStatus(msg, true);
                return { ok: false, error: msg, message: msg, line: null };
            }
            const result = Cfast.run(compiled, options.runtime);
            if (!result.ok) {
                setStatus(result.error, true);
                return result;
            }
            setOutput(result.output);
            setStatus("Program finished.", false);
            return result;
        }

        function handleInput() {
            if (compiled) {
                compiled = null;
                syncRunButton();
                setStatus("Code changed. Click Compile again.", false);
            }
        }

        function clear() {
            compiled = null;
            syncRunButton();
            setOutput("");
            setStatus("", false);
        }

        if (compileBtn) {
            compileBtn.addEventListener("click", handleCompile);
        }
        if (runBtn) {
            runBtn.addEventListener("click", handleRun);
        }
        if (codeEl) {
            codeEl.addEventListener("input", handleInput);
        }

        syncRunButton();

        return {
            compile: handleCompile,
            run: handleRun,
            clear,
            getState: () => ({ isCompiled: Boolean(compiled) })
        };
    }

    Cfast.init = init;
})(typeof window !== "undefined" ? window : globalThis);
