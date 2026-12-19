# Cfast — Language Design Report

> **Status:** Early language specification / design notes  
> **Project:** Cfast  
> **Purpose:** A programming language intended to be easy and less time-consuming to use.

This report records the Cfast rules and behaviours established so far. Confirmed behaviour is separated from details that still need a decision or implementation test.

---

## 1. Language philosophy

Cfast is designed around concise, readable syntax. Its current design avoids requiring explicit variable declarations and uses indentation to organise blocks.

The language has a distinction between:

- **Compile-time errors:** Problems detected before a program can run. A program with these errors cannot be executed.
- **Runtime behaviour:** What happens when a successfully compiled program executes.

## 2. Comments

Cfast uses `<<` to open a comment and `>>` to close it.

### 2.1 Single-line comments

A comment can begin and end on the same line:

```cfast
<< This is a comment >>
```

Comments can also appear beside executable code:

```cfast
print("wow") << This comment is outside the previous block >>
```

The code outside the comment delimiters remains executable.

### 2.2 Multiline comments

The first line begins with `<<`. Every continuation line must begin with `|`. The comment ends with `>>`.

```cfast
<< This is a comment
| This is still a comment
| More lines, more comment!
>>
```

The closing delimiter may follow the text on a continuation line:

```cfast
<< Suii
| Text, this works too! >>
```

### 2.3 Invalid multiline comments

A continuation line without `|` is invalid:

```cfast
<< First line
Second line
>>
```

A blank line inside a multiline comment is also invalid:

```cfast
<< First line

| Third line
>>
```

Both examples produce:

```text
Error on line 1: comment syntax incomplete
```

A comment that reaches the end of the source without a closing `>>` produces:

```text
comment block not closed
```

An unexpected closing delimiter produces:

```text
Unexpected delimiter found
```

### Comment rules summary

- `<<` opens a comment.
- `>>` closes a comment.
- Every continuation line in a multiline comment must begin with `|`.
- Blank continuation lines are not allowed.
- Code after a closing `>>` is parsed normally.
- Comment syntax errors are compile-time errors.

## 3. Variables

### 3.1 Implicit declaration

Variables are created through assignment. There is no need for an explicit declaration keyword.

```cfast
age = 15
name = "CreatorPoints"
```

The value determines the variable's type automatically.

### 3.2 Reassignment

An existing variable can be reassigned:

```cfast
score = 10
score = 20
score = 30
```

These assignments update the existing variable; they are not treated as duplicate declarations.

### 3.3 Changing a variable's type

A variable can be assigned a value of a different type:

```cfast
mode = 90
mode = "bus"

printn(mode)
```

Output:

```text
bus
```

This establishes that a variable can change from an integer value to a string value.

### 3.4 Invalid variable names

An assignment with no variable name is invalid:

```cfast
= 50
```

Compiler error:

```text
Variable name cannot be null
```

### 3.5 Undefined variables

Referencing a variable that cannot be found in the current context is a compile-time error.

```cfast
printn(username)
```

Compiler error:

```text
"username" not found in the current context
```

## 4. Printing

Cfast currently has two printing functions.

### 4.1 `print()`

Prints the supplied content without automatically adding a newline.

```cfast
print("Hello")
print("World")
```

The two strings are printed without an automatic line break between them.

### 4.2 `printn()`

Prints the supplied content and adds a newline.

```cfast
printn("Hello")
printn("World")
```

Output:

```text
Hello
World
```

### 4.3 Empty `printn()`

An empty call is valid:

```cfast
printn()
```

It prints an empty line. This is not a compiler error.

### 4.4 Concatenation

The `+` operator can combine strings and variable values in printed output.

```cfast
print("text" + var)
```

If `var` contains the integer `99`, the output is:

```text
text99
```

## 5. Strings and escape sequences

Cfast uses semicolons for string escape sequences.

| Escape | Meaning |
|---|---|
| `;n` | Newline |
| `;"` | Literal double quote |
| `;;` | Literal semicolon |
| `;x` | Discards the semicolon and keeps the following character, for an otherwise unrecognised escape |

Example:

```cfast
printn("Hello;nWorld")
```

Output:

```text
Hello
World
```

An unknown escape drops the semicolon:

```cfast
printn("Hello;zWorld")
```

Output:

```text
HellozWorld
```

An unterminated string is a compile-time error:

```cfast
name = "CreatorPoints
```

Compiler error:

```text
Expected "
```

## 6. Loops and indentation

Cfast uses `loop()` for repetition.

### 6.1 Basic loop

The established block form uses a colon and indentation:

```cfast
loop(5):
    printn("Hello!")
```

The loop repeats its indented body five times.

### 6.2 Nested loops

Nested loops are supported:

```cfast
loop(2):
    loop(2):
        printn("Hi")
```

This prints `Hi` four times, each on a new line.

### 6.3 Loop count type

The loop count must be an integer.

```cfast
loop("five"):
    printn("Hello")
```

Compiler error:

```text
Expected Integer, got String
```

### 6.4 Negative loop count

A negative integer is rejected during compilation.

```cfast
loop(-3):
    printn("Hello")
```

Compiler error:

```text
loop() cannot have negative integer
```

### 6.5 Indentation and block membership

Indentation determines whether a statement belongs to a loop body.

For example:

```cfast
loop(3):
printn("Hello")
```

The unindented `printn()` is outside the loop body, so it executes once. The loop itself has an empty body and runs without printing anything.

A loop without an indented body can therefore be empty. A test using `loop(5)` without a colon and an indented print statement also resulted in the loop having no visible body and the print executing once. The exact grammar and significance of the colon in this case still need to be formally specified.

## 7. Scope and contexts

Cfast has introduced the concept of local and global variables.

The current design discussion establishes that variables outside a block are not automatically loaded into that block's context. Variable lookup is context-sensitive, and an unavailable variable can produce a compile-time error.

The complete rules for local and global scope have not yet been finalised. In particular, the following need explicit decisions and tests:

- Whether a loop creates a new local scope.
- Whether a loop can read variables from an outer scope.
- Whether assignments inside a loop modify an outer variable or create a local one.
- Whether nested loops can access variables from their parent loop.
- Whether a `global` keyword is needed.

These are intentionally left open rather than assumed.

## 8. Compiler errors recorded so far

The following messages have been established through the language-design tests.

| Situation | Compiler error |
|---|---|
| Comment reaches end of source without closing | `comment block not closed` |
| Invalid multiline comment continuation or blank line | `comment syntax incomplete` |
| Unexpected closing comment delimiter | `Unexpected delimiter found` |
| Assignment has no variable name | `Variable name cannot be null` |
| String is not closed | `Expected "` |
| Function call is missing `)` | `Expected )` |
| Loop count is a string instead of an integer | `Expected Integer, got String` |
| Variable is unavailable in the current context | `"<name>" not found in the current context` |
| Loop count is negative | `loop() cannot have negative integer` |

A program with a compiler error cannot be run. Runtime output is therefore not applicable to those cases.

## 9. Confirmed behaviour examples

### Variables and printing

```cfast
age = 15
age = 16
printn(age)
```

Output:

```text
16
```

### Dynamic type reassignment

```cfast
mode = 90
mode = "bus"
printn(mode)
```

Output:

```text
bus
```

### Nested loops

```cfast
loop(2):
    loop(2):
        printn("Hi")
```

Output:

```text
Hi
Hi
Hi
Hi
```

### Empty print

```cfast
printn()
```

Output: one empty line.

### Comment followed by executable code

```cfast
<< This is a comment
| The comment continues here
>> print("wow")
```

The comment is ignored, and `print("wow")` is executable.

## 10. Open specification questions

The following details should be decided before treating this report as a complete language specification:

1. Exact scope and visibility rules for global, local, and nested variables.
2. Whether the colon is always required after `loop(<integer>)`.
3. Whether an empty loop body is always valid.
4. Whether a trailing semicolon inside a string, such as `"Hello;"`, is a literal semicolon or an error.
5. Whether comment delimiters can be escaped or appear literally inside strings.
6. Whether the compiler reports only the first error or can report multiple errors in one compilation.
7. The complete set of supported value types and operators.

---

**Note:** This document records the behaviour demonstrated and decisions stated during Cfast's design so far. Suggestions and unresolved questions are not presented as implemented language features.
