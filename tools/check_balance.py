#!/usr/bin/env python3
"""Rough JS sanity check: balanced braces/parens/brackets outside strings, comments and regex-ish."""
import sys, re
src = open(sys.argv[1] if len(sys.argv) > 1 else 'app.js', encoding='utf-8').read()
i, n = 0, len(src)
stack = []
pairs = {')': '(', '}': '{', ']': '['}
line = 1
prev = ''
def regex_can_start(p):
    return p == '' or p in '(,=:[!&|?{};+-*%~^<>return'
while i < n:
    c = src[i]
    if c == '\n':
        line += 1; i += 1; continue
    if c == '/' and i + 1 < n and src[i+1] == '/':
        j = src.find('\n', i); i = n if j < 0 else j; continue
    if c == '/' and i + 1 < n and src[i+1] == '*':
        j = src.find('*/', i + 2); i = n if j < 0 else j + 2; continue
    if c in '"\'`':
        q = c; i += 1
        while i < n:
            if src[i] == '\\': i += 2; continue
            if src[i] == q: i += 1; break
            if src[i] == '\n':
                line += 1
            i += 1
        continue
    if c == '/' and regex_can_start(prev):
        i += 1
        in_class = False
        while i < n:
            ch = src[i]
            if ch == '\\': i += 2; continue
            if ch == '[': in_class = True
            elif ch == ']': in_class = False
            elif ch == '/' and not in_class:
                i += 1; break
            elif ch == '\n': break
            i += 1
        prev = '/'
        continue
    if c in '({[':
        stack.append((c, line))
    elif c in ')}]':
        if not stack or stack[-1][0] != pairs[c]:
            print('MISMATCH %s at line %d (opened %s)' % (c, line, stack[-1] if stack else None)); sys.exit(1)
        stack.pop()
    if not c.isspace(): prev = c
    i += 1
if stack:
    print('UNCLOSED', stack[-3:]); sys.exit(1)
print('balanced OK')
