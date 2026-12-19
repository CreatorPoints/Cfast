(function (global) {
    const MAX_NESTING = 64;
    const DEFAULT_MAX_STEPS = 100000;
    const DEFAULT_MAX_OUTPUT = 200000;

    function makeError(line, message) {
        return {
            ok: false,
            line,
            message,
            error: line ? `Error on line ${line}: ${message}` : message
        };
    }

    function stripComments(source) {
        const lines = source.replace(/\r\n?/g, "\n").split("\n");
        const output = [];
        let inComment = false;
        let commentStartLine = 0;

        for (let i = 0; i < lines.length; i += 1) {
            const lineNum = i + 1;
            const raw = lines[i];
            let pos = 0;
            let cleaned = "";
            let startedInComment = inComment;
            let wroteCodeAfterClose = false;

            if (inComment) {
                const trimmed = raw.trimStart();
                if (trimmed.length === 0) {
                    return makeError(commentStartLine, "comment syntax incomplete");
                }
                if (trimmed.startsWith(">>")) {
                    pos = raw.length - trimmed.length + 2;
                    inComment = false;
                    wroteCodeAfterClose = true;
                } else if (trimmed.startsWith("|")) {
                    pos = raw.length - trimmed.length + 1;
                } else {
                    return makeError(commentStartLine, "comment syntax incomplete");
                }
            }

            while (pos < raw.length) {
                if (inComment) {
                    const closeAt = raw.indexOf(">>", pos);
                    if (closeAt === -1) {
                        break;
                    }
                    inComment = false;
                    pos = closeAt + 2;
                    if (startedInComment && cleaned.length === 0) {
                        wroteCodeAfterClose = true;
                    }
                    continue;
                }

                const openAt = raw.indexOf("<<", pos);
                const closeAt = raw.indexOf(">>", pos);

                if (closeAt !== -1 && (openAt === -1 || closeAt < openAt)) {
                    return makeError(lineNum, "Unexpected delimiter found");
                }

                if (openAt === -1) {
                    const chunk = raw.slice(pos);
                    cleaned += wroteCodeAfterClose && cleaned.length === 0 ? chunk.trimStart() : chunk;
                    break;
                }

                const chunk = raw.slice(pos, openAt);
                cleaned += wroteCodeAfterClose && cleaned.length === 0 ? chunk.trimStart() : chunk;
                inComment = true;
                commentStartLine = lineNum;
                pos = openAt + 2;
            }

            output.push({ line: lineNum, text: cleaned });
        }

        if (inComment) {
            return makeError(commentStartLine, "comment block not closed");
        }

        return { ok: true, lines: output };
    }

    function tokenize(text, line) {
        const tokens = [];
        let i = 0;

        while (i < text.length) {
            const ch = text[i];

            if (ch === " " || ch === "\t") {
                i += 1;
                continue;
            }

            if (ch === '"') {
                i += 1;
                let value = "";
                let closed = false;
                while (i < text.length) {
                    const c = text[i];
                    if (c === ";") {
                        i += 1;
                        if (i >= text.length) {
                            return makeError(line, 'Expected "');
                        }
                        const esc = text[i];
                        if (esc === "n") {
                            value += "\n";
                        } else if (esc === '"') {
                            value += '"';
                        } else if (esc === ";") {
                            value += ";";
                        } else {
                            value += esc;
                        }
                        i += 1;
                        continue;
                    }
                    if (c === '"') {
                        closed = true;
                        i += 1;
                        break;
                    }
                    value += c;
                    i += 1;
                }
                if (!closed) {
                    return makeError(line, 'Expected "');
                }
                tokens.push({ type: "STRING", value });
                continue;
            }

            if (ch >= "0" && ch <= "9") {
                const start = i;
                while (i < text.length && text[i] >= "0" && text[i] <= "9") {
                    i += 1;
                }
                const num = Number(text.slice(start, i));
                if (!Number.isSafeInteger(num)) {
                    return makeError(line, "Integer out of range");
                }
                tokens.push({ type: "INT", value: num });
                continue;
            }

            if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_") {
                const start = i;
                while (
                    i < text.length &&
                    ((text[i] >= "a" && text[i] <= "z") ||
                        (text[i] >= "A" && text[i] <= "Z") ||
                        (text[i] >= "0" && text[i] <= "9") ||
                        text[i] === "_")
                ) {
                    i += 1;
                }
                tokens.push({ type: "IDENT", value: text.slice(start, i) });
                continue;
            }

            if (ch === "+") {
                tokens.push({ type: "PLUS", value: "+" });
                i += 1;
                continue;
            }
            if (ch === "-") {
                tokens.push({ type: "MINUS", value: "-" });
                i += 1;
                continue;
            }
            if (ch === "=") {
                tokens.push({ type: "EQ", value: "=" });
                i += 1;
                continue;
            }
            if (ch === "(") {
                tokens.push({ type: "LPAREN", value: "(" });
                i += 1;
                continue;
            }
            if (ch === ")") {
                tokens.push({ type: "RPAREN", value: ")" });
                i += 1;
                continue;
            }
            if (ch === ":") {
                tokens.push({ type: "COLON", value: ":" });
                i += 1;
                continue;
            }

            return makeError(line, `Unexpected character "${ch}"`);
        }

        return { ok: true, tokens };
    }

    function parseValue(tokens, state, line, allowMinus) {
        const tok = tokens[state.pos];
        if (!tok) {
            return makeError(line, "Expected expression");
        }

        if (tok.type === "STRING") {
            state.pos += 1;
            return { ok: true, node: { kind: "literal", valueType: "string", value: tok.value, line } };
        }

        if (tok.type === "INT") {
            state.pos += 1;
            return { ok: true, node: { kind: "literal", valueType: "int", value: tok.value, line } };
        }

        if (tok.type === "MINUS" && tokens[state.pos + 1] && tokens[state.pos + 1].type === "INT") {
            state.pos += 2;
            return { ok: true, node: { kind: "literal", valueType: "int", value: -tokens[state.pos - 1].value, line } };
        }

        if (tok.type === "MINUS" && allowMinus && tokens[state.pos + 1] && tokens[state.pos + 1].type === "IDENT") {
            state.pos += 2;
            return {
                ok: true,
                node: {
                    kind: "binary",
                    op: "-",
                    left: { kind: "literal", valueType: "int", value: 0, line },
                    right: { kind: "var", name: tokens[state.pos - 1].value, line },
                    line
                }
            };
        }

        if (tok.type === "IDENT") {
            state.pos += 1;
            return { ok: true, node: { kind: "var", name: tok.value, line } };
        }

        return makeError(line, `Unexpected token "${tok.value}"`);
    }

    function parseExpr(tokens, state, line, allowMinus) {
        const first = parseValue(tokens, state, line, allowMinus);
        if (!first.ok) {
            return first;
        }

        let left = first.node;
        while (state.pos < tokens.length) {
            const opTok = tokens[state.pos];
            if (opTok.type === "PLUS" || (allowMinus && opTok.type === "MINUS")) {
                state.pos += 1;
                const right = parseValue(tokens, state, line, allowMinus);
                if (!right.ok) {
                    return right;
                }
                left = { kind: "binary", op: opTok.value, left, right: right.node, line };
                continue;
            }
            break;
        }

        return { ok: true, node: left };
    }

    function parseStatement(tokens, line) {
        const first = tokens[0];
        const state = { pos: 0 };

        if (first.type === "EQ") {
            return makeError(line, "Variable name cannot be null");
        }

        if (first.type === "IDENT" && first.value === "set") {
            if (!tokens[1] || tokens[1].type === "EQ") {
                return makeError(line, "Variable name cannot be null");
            }
            if (tokens[1].type !== "IDENT") {
                return makeError(line, `Invalid variable name "${tokens[1].value}"`);
            }
            if (!tokens[2] || tokens[2].type !== "EQ") {
                return makeError(line, "Expected =");
            }
            state.pos = 3;
            if (state.pos >= tokens.length) {
                return makeError(line, "Expected value after =");
            }
            const expr = parseExpr(tokens, state, line, false);
            if (!expr.ok) {
                return expr;
            }
            if (state.pos < tokens.length) {
                return makeError(line, `Unexpected token "${tokens[state.pos].value}"`);
            }
            return { ok: true, stmt: { kind: "assign", name: tokens[1].value, isConst: true, expr: expr.node, line } };
        }

        if (first.type === "IDENT" && tokens[1] && tokens[1].type === "LPAREN") {
            const fnName = first.value;
            state.pos = 2;

            if (fnName === "loop") {
                if (state.pos >= tokens.length || tokens[state.pos].type === "RPAREN") {
                    return makeError(line, "Expected Integer");
                }
                const countExpr = parseExpr(tokens, state, line, true);
                if (!countExpr.ok) {
                    return countExpr;
                }
                if (!tokens[state.pos] || tokens[state.pos].type !== "RPAREN") {
                    return makeError(line, "Expected )");
                }
                state.pos += 1;
                let hasColon = false;
                if (tokens[state.pos] && tokens[state.pos].type === "COLON") {
                    hasColon = true;
                    state.pos += 1;
                }
                if (state.pos < tokens.length) {
                    return makeError(line, `Unexpected token "${tokens[state.pos].value}"`);
                }
                return { ok: true, stmt: { kind: "loop", count: countExpr.node, hasColon, body: [], line } };
            }

            if (fnName === "print" || fnName === "printn") {
                let exprNode = null;
                if (state.pos < tokens.length && tokens[state.pos].type !== "RPAREN") {
                    const parsed = parseExpr(tokens, state, line, false);
                    if (!parsed.ok) {
                        return parsed;
                    }
                    exprNode = parsed.node;
                }
                if (!tokens[state.pos] || tokens[state.pos].type !== "RPAREN") {
                    return makeError(line, "Expected )");
                }
                state.pos += 1;
                if (state.pos < tokens.length) {
                    return makeError(line, `Unexpected token "${tokens[state.pos].value}"`);
                }
                return { ok: true, stmt: { kind: "print", newline: fnName === "printn", expr: exprNode, line } };
            }

            return makeError(line, `Unknown function "${fnName}"`);
        }

        if (first.type === "IDENT" && tokens[1] && tokens[1].type === "EQ") {
            state.pos = 2;
            if (state.pos >= tokens.length) {
                return makeError(line, "Expected value after =");
            }
            const expr = parseExpr(tokens, state, line, false);
            if (!expr.ok) {
                return expr;
            }
            if (state.pos < tokens.length) {
                return makeError(line, `Unexpected token "${tokens[state.pos].value}"`);
            }
            return { ok: true, stmt: { kind: "assign", name: first.value, isConst: false, expr: expr.node, line } };
        }

        return makeError(line, `Unexpected token "${first.value}"`);
    }

    function measureIndent(raw) {
        let count = 0;
        for (let i = 0; i < raw.length; i += 1) {
            if (raw[i] === " ") {
                count += 1;
            } else if (raw[i] === "\t") {
                count += 4;
            } else {
                break;
            }
        }
        return count;
    }

    function parseLines(lines) {
        const root = [];
        const stack = [{ indent: -1, body: root }];
        let pendingLoop = null;

        for (let i = 0; i < lines.length; i += 1) {
            const entry = lines[i];
            const trimmed = entry.text.trim();
            if (trimmed.length === 0) {
                continue;
            }

            const indent = measureIndent(entry.text);

            if (pendingLoop && indent > pendingLoop.parentIndent) {
                if (stack.length >= MAX_NESTING) {
                    return makeError(entry.line, "Maximum nesting depth exceeded");
                }
                stack.push({ indent, body: pendingLoop.node.body });
                pendingLoop = null;
            } else {
                pendingLoop = null;
                while (stack.length > 1 && indent < stack[stack.length - 1].indent) {
                    stack.pop();
                }
                const topIndent = stack[stack.length - 1].indent;
                if (indent !== topIndent && stack.length > 1) {
                    return makeError(entry.line, "Invalid indentation");
                }
                if (indent > 0 && stack.length === 1) {
                    return makeError(entry.line, "Invalid indentation");
                }
            }

            const tokenized = tokenize(trimmed, entry.line);
            if (!tokenized.ok) {
                return tokenized;
            }

            const parsed = parseStatement(tokenized.tokens, entry.line);
            if (!parsed.ok) {
                return parsed;
            }

            stack[stack.length - 1].body.push(parsed.stmt);

            if (parsed.stmt.kind === "loop" && parsed.stmt.hasColon) {
                pendingLoop = { node: parsed.stmt, parentIndent: indent };
            }
        }

        return { ok: true, body: root };
    }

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

    function execute(source, options) {
        const compiled = compile(source);
        if (!compiled.ok) {
            return compiled;
        }
        return run(compiled.program, options);
    }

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
            const result = compile(source);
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
            const result = run(compiled, options.runtime);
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

    global.Cfast = { compile, run, execute, init };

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
})(typeof window !== "undefined" ? window : globalThis);
