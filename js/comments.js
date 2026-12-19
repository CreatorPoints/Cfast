(function (global) {
    const Cfast = global.Cfast || (global.Cfast = {});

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

    Cfast._makeError = makeError;
    Cfast._stripComments = stripComments;
})(typeof window !== "undefined" ? window : globalThis);
