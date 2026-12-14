"""建模流程图（README"怎么建一个景点"一节）：会话开头自动读 CLAUDE.md → 什么时候加载 /new-landmark 技能 → 五步 → 每一版的收尾。
写 docs/flow/建模流程.svg 和 .png（需要 graphviz 的 dot）。做法照 classical_particles/papers/figcode/fig_verif_chain.py：
节点按"谁在做"上色，最后一行图例。改流程时改这里再跑：python3 tools/fig_flow.py
"""
import pathlib, subprocess

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'docs' / 'flow'
FONT = 'Hiragino Sans GB'
# 类型：(填色, 边框色, 图例)
KIND = {
    'auto':  ('#e8e8e8', '#666666', 'Claude Code 自动做'),
    'user':  ('#fce5cd', '#b45f06', '用户'),
    'skill': ('#cfe2f3', '#1155cc', '/new-landmark 技能里的步骤'),
    'stop':  ('#fff2cc', '#bf9000', '停下来等用户'),
    'check': ('#d9ead3', '#38761d', '自查、记账'),
}
# id: (类型, 文字, 形状)
NODES = {
    'open':   ('user', '在 xihu-4d 目录\n开一个 Claude Code 会话', 'box'),
    'claude': ('auto', '自动读入 CLAUDE.md（规矩）\n中文；改之前先复述；每轮一版（规矩 11）；\ndesign/README 最多三张图（13）；禁止挖山（16）……', 'box'),
    'ask':    ('user', '用户说："/new-landmark 鼓楼"\n或"研究某某，然后建模""做某某景点"', 'box'),
    'is_new': ('auto', '是新建 / 重做景点？', 'diamond'),
    'other':  ('auto', '别的事：照 CLAUDE.md 规矩做', 'box'),
    'skill':  ('auto', '加载 /new-landmark 技能\n.claude/skills/new-landmark/SKILL.md\n（通用做法 + 本项目约定）', 'box'),
    's1':     ('skill', '① 调研卡\n老照片、OSM 定位、文献\ndocs/research/景点名.md', 'box'),
    'w1':     ('stop', '用户看调研结论\n说"开始建模"', 'box'),
    's2':     ('skill', '② 设计页（不进主地图）\ndesign/景点.html\n和老照片同角度截图对照', 'box'),
    'c2':     ('check', '自查：叠面 0、\n各机位截图看一遍、页面不报错', 'box'),
    'w2':     ('stop', '用户审设计页', 'box'),
    'r2':     ('skill', '复述 → 用户说"改" → 改\n（每一轮算一版）', 'box'),
    's3':     ('skill', '③ 主地图打地基\n在主地图里量地面、路、河；\n周围院落让开；只垫不挖', 'box'),
    'w3':     ('stop', '用户看地基', 'box'),
    's4':     ('skill', '④ 盖房子\n主地图放全套', 'box'),
    'w4':     ('stop', '用户在主地图里看', 'box'),
    's5':     ('skill', '⑥ 之后每轮意见\n复述 → 改 → 自查（每轮一版）', 'box'),
    't5':     ('skill', '⑤ 性能测试（AI 自己跑，5 分钟以内）\n快速验收，和基线比：画面出来不变慢、\n拖动不变卡、手机生成 ≤ 0.5 秒\ndocs/景点与渲染性能验收SOP.md', 'box'),
    'tp':     ('check', '过了吗？', 'diamond'),
    'tf':     ('check', '不合并：先压下来再测\n要保留画质的交给用户定', 'box'),
    'docs':   ('check', '每一版都做：四份文档同步\nREADME 版本表 · CHANGELOG · DAILY · design/README\n+ devlog', 'box'),
    'cd':     ('check', 'npm run check:docs\n有 ✗ 吗？', 'diamond'),
    'fix':    ('check', '先改掉 ✗，不提交、不推', 'box'),
    'push':   ('check', '提交、合进 main、推上去', 'box'),
}
EDGES = [
    ('open', 'claude', ''), ('claude', 'ask', ''), ('ask', 'is_new', ''),
    ('is_new', 'skill', '是'), ('is_new', 'other', '不是'),
    ('skill', 's1', ''), ('s1', 'w1', ''), ('w1', 's2', ''),
    ('s2', 'c2', ''), ('c2', 'w2', ''), ('w2', 'r2', '有意见'), ('r2', 'c2', '改完'), ('w2', 's3', '可以了，打地基'),
    ('s3', 'w3', ''), ('w3', 's3', '有意见，改'), ('w3', 's4', '地基对了'),
    ('s4', 'w4', ''), ('w4', 's5', '有意见'), ('s5', 'w4', '改完'),
    ('w4', 't5', '看过了'), ('t5', 'tp', ''), ('tp', 'tf', '没过'), ('tf', 't5', ''), ('tp', 'docs', '过了'),  # 12-14 加第 ⑤ 步性能测试
    ('cd', 'fix', '有'), ('fix', 'cd', ''), ('cd', 'push', '没有'),
]
# 每一版收尾（虚线）：从这几步出来都要走记账
DOC_FROM = ['r2', 's3']


def esc(t: str) -> str:
    return t.replace('"', '\\"').replace('\n', '\\n')  # 引号转义、换行写成 \\n


def dot_source() -> str:
    L = ['digraph G {', f'  graph [rankdir=TB, fontname="{FONT}", nodesep=0.35, ranksep=0.32, pad=0.3, bgcolor="white"];',
         f'  node [fontname="{FONT}", fontsize=12, style="filled,rounded", penwidth=1.4, margin="0.18,0.08"];',
         f'  edge [fontname="{FONT}", fontsize=11, color="#555555", arrowsize=0.8];']
    for k, (kind, text, shape) in NODES.items():
        fill, line, _ = KIND[kind]
        style = 'filled' if shape == 'diamond' else 'filled,rounded'
        L.append(f'  {k} [label="{esc(text)}", shape={shape}, fillcolor="{fill}", color="{line}", style="{style}"];')
    for a, b, lab in EDGES:
        L.append(f'  {a} -> {b}' + (f' [label=" {esc(lab)} "]' if lab else '') + ';')
    for a in DOC_FROM:
        L.append(f'  {a} -> docs [style=dashed, color="#38761d", constraint=false];')
    L.append('  docs -> cd [color="#38761d"];')
    L.append('  { rank=same; is_new; other; }')
    L.append('  { rank=same; w2; r2; }')
    L.append('  { rank=same; w4; s5; }')
    L.append('  { rank=same; tp; tf; }')
    # 图例
    leg = ''.join(f'<TR><TD BGCOLOR="{f}" WIDTH="18"> </TD><TD ALIGN="LEFT"> {t}</TD></TR>' for f, _, t in KIND.values())
    leg += '<TR><TD>⇢</TD><TD ALIGN="LEFT"> 虚线：每一版都要做的记账</TD></TR>'
    L.append(f'  legend [shape=plaintext, style="", label=<<TABLE BORDER="0" CELLBORDER="0" CELLSPACING="3"><TR><TD COLSPAN="2"><B>图例</B></TD></TR>{leg}</TABLE>>];')
    L.append('  { rank=same; open; legend; }')
    L.append('}')
    return '\n'.join(L)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    src = dot_source()
    (OUT / '建模流程.dot').write_text(src, encoding='utf-8')
    for fmt in ('svg', 'png'):
        args = ['dot', f'-T{fmt}', '-o', str(OUT / f'建模流程.{fmt}')] + (['-Gdpi=140'] if fmt == 'png' else [])
        subprocess.run(args, input=src.encode('utf-8'), check=True)
    print('写好了：', OUT / '建模流程.svg', OUT / '建模流程.png')
