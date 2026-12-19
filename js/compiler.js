(function (global) {
    const Cfast = global.Cfast || (global.Cfast = {});
    const makeError = Cfast._makeError;
    const stripComments = Cfast._stripComments;
    const parseLines = Cfast._parseLines;

    function findInScope(scope, name) {
        let cursor = scope;
        let isOuter = false;
        while (cursor) {
            if (cursor.vars.has(name)) {
                return { entry: cursor.vars.get(name), isOuter };
            }
            cursor = cursor.parent;
            isOuter = true;
        }
        return null;
    }

    function checkExpr(node, scope, numericContext) {
        if (node.kind === "literal") {
            return { ok: true, type: node.valueType, hasValue: true, value: node.value };
        }

        if (node.kind === "var") {
            const found = findInScope(scope, node.name);
            if (!found) {
                return makeError(node.line, `"${node.name}" not found in the current context`);
            }
            return {
                ok: true,
                type: found.entry.type,
                hasValue: found.entry.hasValue,
                value: found.entry.value
            };
        }

        if (node.kind === "binary") {
            const left = checkExpr(node.left, scope, numericContext);
            if (!left.ok) {
                return left;
            }
            const right = checkExpr(node.right, scope, numericContext);
            if (!right.ok) {
                return right;
            }

            if (numericContext) {
                if (left.type !== "int") {
                    return makeError(node.line, `Expected Integer, got ${left.type === "string" ? "String" : "Unknown"}`);
                }
                if (right.type !== "int") {
                    return makeError(node.line, `Expected Integer, got ${right.type === "string" ? "String" : "Unknown"}`);
                }
                const hasValue = left.hasValue && right.hasValue;
                const value = hasValue ? (node.op === "+" ? left.value + right.value : left.value - right.value) : 0;
                return { ok: true, type: "int", hasValue, value };
            }

            const hasValue = left.hasValue && right.hasValue;
            const value = hasValue ? String(left.value) + String(right.value) : "";
            return { ok: true, type: "string", hasValue, value };
        }

        return makeError(node.line, "Invalid expression");
    }

    function checkBlock(stmts, scope) {
        for (let i = 0; i < stmts.length; i += 1) {
            const stmt = stmts[i];

            if (stmt.kind === "assign") {
                const existing = findInScope(scope, stmt.name);
                if (existing && existing.isOuter) {
                    return makeError(stmt.line, `Cannot modify outer variable "${stmt.name}"`);
                }
                if (existing && existing.entry.isConst) {
                    return makeError(stmt.line, `Cannot reassign constant "${stmt.name}"`);
                }
                if (existing && stmt.isConst) {
                    return makeError(stmt.line, `Cannot declare constant "${stmt.name}": already exists`);
                }
                const val = checkExpr(stmt.expr, scope, false);
                if (!val.ok) {
                    return val;
                }
                scope.vars.set(stmt.name, {
                    type: val.type,
                    isConst: stmt.isConst,
                    hasValue: val.hasValue,
                    value: val.value
                });
                continue;
            }

            if (stmt.kind === "print") {
                if (stmt.expr) {
                    const val = checkExpr(stmt.expr, scope, false);
                    if (!val.ok) {
                        return val;
                    }
                }
                continue;
            }

            if (stmt.kind === "loop") {
                const count = checkExpr(stmt.count, scope, true);
                if (!count.ok) {
                    return count;
                }
                if (count.type !== "int") {
                    return makeError(stmt.line, `Expected Integer, got ${count.type === "string" ? "String" : "Unknown"}`);
                }
                if (count.hasValue && count.value < 0) {
                    return makeError(stmt.line, "loop() cannot have negative integer");
                }
                const childScope = { parent: scope, vars: new Map() };
                const bodyCheck = checkBlock(stmt.body, childScope);
                if (!bodyCheck.ok) {
                    return bodyCheck;
                }
            }
        }

        return { ok: true };
    }

    function compile(source) {
        if (typeof source !== "string") {
            return makeError(null, "Source code must be a string");
        }

        const stripped = stripComments(source);
        if (!stripped.ok) {
            return stripped;
        }

        const parsed = parseLines(stripped.lines);
        if (!parsed.ok) {
            return parsed;
        }

        const rootScope = { parent: null, vars: new Map() };
        const checked = checkBlock(parsed.body, rootScope);
        if (!checked.ok) {
            return checked;
        }

        return { ok: true, program: { body: parsed.body } };
    }

    Cfast.compile = compile;
})(typeof window !== "undefined" ? window : globalThis);
