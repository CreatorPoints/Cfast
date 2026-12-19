(function (global) {
    const Cfast = global.Cfast || (global.Cfast = {});
    const makeError = Cfast._makeError;
    const MAX_NESTING = 64;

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

    Cfast._parseLines = parseLines;
})(typeof window !== "undefined" ? window : globalThis);
