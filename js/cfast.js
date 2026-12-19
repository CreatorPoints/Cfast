(function (global) {
    const Cfast = global.Cfast || (global.Cfast = {});

    Cfast.execute = function execute(source, options) {
        const compiled = Cfast.compile(source);
        if (!compiled.ok) {
            return compiled;
        }
        return Cfast.run(compiled.program, options);
    };

    if (typeof document !== "undefined") {
        const boot = () => {
            if (document.querySelector("#cfast-code")) {
                Cfast.init();
            }
        };
        if (document.readyState === "loading") {
            document.addEventListener("DOMContentLoaded", boot);
        } else {
            boot();
        }
    }
})(typeof window !== "undefined" ? window : globalThis);
