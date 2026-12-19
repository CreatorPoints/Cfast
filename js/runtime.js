(function (global) {
    const Cfast = global.Cfast || (global.Cfast = {});
    const makeError = Cfast._makeError;
    const DEFAULT_MAX_STEPS = 100000;
    const DEFAULT_MAX_OUTPUT = 200000;

    function readVar(scope, name, line) {
        let cursor = scope;
        while (cursor) {
            if (cursor.vars.has(name)) {
                return { ok: true, value: cursor.vars.get(name) };
            }
            cursor = cursor.parent;
        }
        return makeError(line, `"${name}" not found in the current context`);
    }

    function evalExpr(node, scope, numericContext) {
        if (node.kind === "literal") {
            return { ok: true, value: node.value };
        }

        if (node.kind === "var") {
            return readVar(scope, node.name, node.line);
        }

        if (node.kind === "binary") {
            const left = evalExpr(node.left, scope, numericContext);
            if (!left.ok) {
                return left;
            }
            const right = evalExpr(node.right, scope, numericContext);
            if (!right.ok) {
                return right;
            }
            if (numericContext) {
                return { ok: true, value: node.op === "+" ? left.value + right.value : left.value - right.value };
            }
            return { ok: true, value: String(left.value) + String(right.value) };
        }

        return makeError(node.line, "Invalid expression");
    }

    function execBlock(stmts, scope, ctx) {
        for (let i = 0; i < stmts.length; i += 1) {
            ctx.steps += 1;
            if (ctx.steps > ctx.maxSteps) {
                return makeError(stmts[i].line, "Execution limit exceeded");
            }

            const stmt = stmts[i];

            if (stmt.kind === "assign") {
                const val = evalExpr(stmt.expr, scope, false);
                if (!val.ok) {
                    return val;
                }
                scope.vars.set(stmt.name, val.value);
                continue;
            }

            if (stmt.kind === "print") {
                let chunk = "";
                if (stmt.expr) {
                    const val = evalExpr(stmt.expr, scope, false);
                    if (!val.ok) {
                        return val;
                    }
                    chunk = String(val.value);
                }
                if (stmt.newline) {
                    chunk += "\n";
                }
                ctx.outputLength += chunk.length;
                if (ctx.outputLength > ctx.maxOutput) {
                    return makeError(stmt.line, "Output limit exceeded");
                }
                ctx.chunks.push(chunk);
                continue;
            }

            if (stmt.kind === "loop") {
                const countVal = evalExpr(stmt.count, scope, true);
                if (!countVal.ok) {
                    return countVal;
                }
                if (typeof countVal.value !== "number" || !Number.isInteger(countVal.value)) {
                    return makeError(stmt.line, "Expected Integer, got String");
                }
                if (countVal.value < 0) {
                    return makeError(stmt.line, "loop() cannot have negative integer");
                }
                for (let iter = 0; iter < countVal.value; iter += 1) {
                    ctx.steps += 1;
                    if (ctx.steps > ctx.maxSteps) {
                        return makeError(stmt.line, "Execution limit exceeded");
                    }
                    const iterScope = { parent: scope, vars: new Map() };
                    const res = execBlock(stmt.body, iterScope, ctx);
                    if (!res.ok) {
                        return res;
                    }
                }
            }
        }

        return { ok: true };
    }

    function run(program, options = {}) {
        if (!program || !Array.isArray(program.body)) {
            return makeError(null, "No compiled program to run");
        }

        const ctx = {
            chunks: [],
            steps: 0,
            outputLength: 0,
            maxSteps: Number.isInteger(options.maxSteps) && options.maxSteps > 0 ? options.maxSteps : DEFAULT_MAX_STEPS,
            maxOutput: Number.isInteger(options.maxOutput) && options.maxOutput > 0 ? options.maxOutput : DEFAULT_MAX_OUTPUT
        };

        const rootScope = { parent: null, vars: new Map() };
        const result = execBlock(program.body, rootScope, ctx);
        if (!result.ok) {
            return result;
        }

        return { ok: true, output: ctx.chunks.join("") };
    }

    Cfast.run = run;
})(typeof window !== "undefined" ? window : globalThis);
