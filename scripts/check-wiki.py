"""위키 검사: 트리 일관성(frontmatter), 상대 링크, 대시 문자.
사용: python3 scripts/check-wiki.py docs/wiki
시켜용 scripts/check-wiki.py를 가져와 링크와 대시 검사를 더했다."""
import os, re, sys

root = sys.argv[1] if len(sys.argv) > 1 else 'docs/wiki'
DASH = re.compile('[' + chr(0x2013) + chr(0x2014) + ']')
docs = {}
errors = 0

def err(*a):
    global errors
    print(*a); errors += 1

for d, _, fs in os.walk(root):
    for f in fs:
        if not f.endswith('.md'):
            continue
        p = os.path.normpath(os.path.join(d, f))
        txt = open(p, encoding='utf-8').read()
        for i, line in enumerate(txt.split('\n'), 1):
            if DASH.search(line):
                err('DASH', f'{p}:{i}')
        m = re.match(r'^---\n(.*?)\n---\n', txt, re.S)
        if not m:
            err('NO FRONTMATTER', p); continue
        fm = m.group(1)
        node = re.search(r'^node:\s*(\S+)', fm, re.M)
        parent = re.search(r'^parent:\s*(\S+)', fm, re.M)
        kids = re.findall(r'^\s+-\s+(\S+)', fm, re.M)
        docs[p] = (node and node.group(1), parent and parent.group(1), kids, txt)

listed = set()
for p, (node, parent, kids, txt) in docs.items():
    base = os.path.dirname(p)
    for k in kids:
        kp = os.path.normpath(os.path.join(base, k))
        listed.add(kp)
        if kp not in docs:
            err('MISSING CHILD', p, '->', k)
        else:
            kpar = docs[kp][1]
            if kpar is None or os.path.normpath(os.path.join(os.path.dirname(kp), kpar)) != p:
                err('PARENT MISMATCH', kp, 'says', kpar, 'but listed by', p)
    if node == 'leaf' and kids:
        err('LEAF WITH CHILDREN', p)
    if node in ('internal', 'root') and not kids:
        err('INTERNAL WITHOUT CHILDREN', p)
    # 마크다운 링크 [x](상대경로.md)
    for target in re.findall(r'\]\(([^)#\s]+\.md)(?:#[^)]*)?\)', txt):
        if '://' in target:
            continue
        tp = os.path.normpath(os.path.join(base, target))
        if not os.path.exists(tp):
            err('BROKEN LINK', p, '->', target)
    # 백틱 안 상대경로 (../ 로 시작하는 .md)
    for target in re.findall(r'`(\.\.?/[^`\s]+\.md)`', txt):
        tp = os.path.normpath(os.path.join(base, target))
        if not os.path.exists(tp):
            err('BROKEN PATH', p, '->', target)

for p, (node, *_rest) in docs.items():
    if node != 'root' and p not in listed:
        err('ORPHAN', p)

print(f'docs={len(docs)} errors={errors}')
sys.exit(1 if errors else 0)
