#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
线性坐标绘制 n^100 与 2^n（不对 y 取对数）
由于数值爆炸，采用多子图分段展示
"""
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.ticker import FuncFormatter

plt.rcParams['font.sans-serif'] = ['DejaVu Sans']
plt.rcParams['axes.unicode_minus'] = False

# 科学计数法格式化
def sci_fmt(x, pos):
    if x == 0:
        return '0'
    exp = int(np.floor(np.log10(abs(x))))
    mant = x / (10 ** exp)
    return f'{mant:.1f}e{exp}'

# ============ 图1：小范围线性（n=1..10），看 n^100 爆炸 ============
fig, axes = plt.subplots(2, 2, figsize=(16, 12))

# --- 子图1: n=1..10, 线性坐标 ---
ax = axes[0, 0]
n = np.arange(1, 11)
n100 = n.astype(float) ** 100
two_n = 2.0 ** n

ax.plot(n, n100, 'bo-', linewidth=2.5, markersize=8, label=r'$n^{100}$')
ax.plot(n, two_n, 'rs-', linewidth=2.5, markersize=8, label=r'$2^n$')
ax.set_xlabel('n', fontsize=13)
ax.set_ylabel('value (linear)', fontsize=13)
ax.set_title(r'Linear scale: n=1..10', fontsize=14, fontweight='bold')
ax.legend(fontsize=12)
ax.grid(True, alpha=0.3)
ax.yaxis.set_major_formatter(FuncFormatter(sci_fmt))
# 标注数值
for xi, yi in zip(n, n100):
    if xi <= 5:
        ax.annotate(f'{yi:.1e}', (xi, yi), textcoords="offset points",
                    xytext=(0, 8), ha='center', fontsize=8, color='blue')

# --- 子图2: n=1..5, 线性坐标（放大看 2^n 和 n^100 早期） ---
ax = axes[0, 1]
n = np.arange(1, 6)
n100 = n.astype(float) ** 100
two_n = 2.0 ** n

ax.plot(n, n100, 'bo-', linewidth=2.5, markersize=10, label=r'$n^{100}$')
ax.plot(n, two_n, 'rs-', linewidth=2.5, markersize=10, label=r'$2^n$')
ax.set_xlabel('n', fontsize=13)
ax.set_ylabel('value (linear)', fontsize=13)
ax.set_title(r'Linear scale: n=1..5 (early stage)', fontsize=14, fontweight='bold')
ax.legend(fontsize=12)
ax.grid(True, alpha=0.3)
ax.yaxis.set_major_formatter(FuncFormatter(sci_fmt))
for xi, yi in zip(n, n100):
    ax.annotate(f'{yi:.1e}', (xi, yi), textcoords="offset points",
                xytext=(0, 8), ha='center', fontsize=9, color='blue')
for xi, yi in zip(n, two_n):
    ax.annotate(f'{yi:.0f}', (xi, yi), textcoords="offset points",
                xytext=(0, -15), ha='center', fontsize=9, color='red')

# --- 子图3: n=1..20, 线性坐标（2^n 开始显现） ---
ax = axes[1, 0]
n = np.arange(1, 21)
n100 = n.astype(float) ** 100
two_n = 2.0 ** n

ax.plot(n, n100, 'bo-', linewidth=2.5, markersize=6, label=r'$n^{100}$')
ax.plot(n, two_n, 'rs-', linewidth=2.5, markersize=6, label=r'$2^n$')
ax.set_xlabel('n', fontsize=13)
ax.set_ylabel('value (linear)', fontsize=13)
ax.set_title(r'Linear scale: n=1..20', fontsize=14, fontweight='bold')
ax.legend(fontsize=12)
ax.grid(True, alpha=0.3)
ax.yaxis.set_major_formatter(FuncFormatter(sci_fmt))

# --- 子图4: n=1..100, 线性坐标（两者都巨大） ---
ax = axes[1, 1]
n = np.arange(1, 101)
n100 = n.astype(float) ** 100
two_n = 2.0 ** n

ax.plot(n, n100, 'b-', linewidth=2.5, label=r'$n^{100}$')
ax.plot(n, two_n, 'r-', linewidth=2.5, label=r'$2^n$')
ax.set_xlabel('n', fontsize=13)
ax.set_ylabel('value (linear)', fontsize=13)
ax.set_title(r'Linear scale: n=1..100', fontsize=14, fontweight='bold')
ax.legend(fontsize=12)
ax.grid(True, alpha=0.3)
ax.yaxis.set_major_formatter(FuncFormatter(sci_fmt))

plt.tight_layout()
plt.savefig('./tmp/linear_multi.png', dpi=150, bbox_inches='tight')
print("图1已保存: ./tmp/linear_multi.png")

# ============ 图2：用大整数精确计算，画到交叉点附近 ============
# 用 Python 大整数避免溢出，但画图需要转 float（会溢出）
# 所以用"归一化"技巧：除以各自的最大值
fig2, axes2 = plt.subplots(1, 2, figsize=(16, 6))

# --- 左图：n=1..1000，用大整数计算，归一化到 [0,1] ---
ax = axes2[0]
n_vals = np.arange(1, 1001)
# 用对数计算相对大小，但画图用归一化
# 为了"线性"视觉，我们画 n^100 / max 和 2^n / max
# 但两者 max 不同，会失真。改用：各自除以 n=1000 时的值
# 这样能看出增长趋势

# 用 log 计算避免溢出，再转回相对值
log_n100 = 100 * np.log10(n_vals)
log_2n = n_vals * np.log10(2)

# 归一化：都除以 n=1000 时的 log 值（这样 y 轴是"相对量级"）
# 但这不是真正的线性值...
# 真正的线性值无法画（溢出），所以用"科学计数法的指数"作为 y 轴
# 这其实等价于 log，但用户要求不取 log...

# 折中方案：画 n^100 和 2^n 的"实际值"但用分段
# 由于无法线性画，我们画 n=1..100 的真实值（float 能表示）
ax = axes2[0]
n = np.arange(1, 101)
n100 = n.astype(float) ** 100
two_n = 2.0 ** n
ax.plot(n, n100, 'b-', linewidth=2.5, label=r'$n^{100}$')
ax.plot(n, two_n, 'r-', linewidth=2.5, label=r'$2^n$')
ax.set_xlabel('n', fontsize=13)
ax.set_ylabel('value (linear)', fontsize=13)
ax.set_title(r'Linear: n=1..100 (real values)', fontsize=14, fontweight='bold')
ax.legend(fontsize=12)
ax.grid(True, alpha=0.3)
ax.yaxis.set_major_formatter(FuncFormatter(sci_fmt))

# --- 右图：n=1..1000，用"科学计数法指数"表示（这是唯一能显示的方式） ---
ax = axes2[1]
n = np.arange(1, 1001)
# 用大整数计算指数部分
exp_n100 = 100 * np.log10(n)
exp_2n = n * np.log10(2)
ax.plot(n, exp_n100, 'b-', linewidth=2.5, label=r'$n^{100}$ (exponent)')
ax.plot(n, exp_2n, 'r-', linewidth=2.5, label=r'$2^n$ (exponent)')
ax.axvline(996, color='gray', linestyle='--', alpha=0.7)
ax.annotate('crossing\nn≈996', xy=(996, 300), xytext=(700, 400),
            fontsize=12, arrowprops=dict(arrowstyle='->', color='black'))
ax.set_xlabel('n', fontsize=13)
ax.set_ylabel(r'$\log_{10}$(value)  [exponent]', fontsize=13)
ax.set_title(r'n=1..1000 (shown as exponent, since values overflow)', fontsize=14, fontweight='bold')
ax.legend(fontsize=12)
ax.grid(True, alpha=0.3)

plt.tight_layout()
plt.savefig('./tmp/linear_compare.png', dpi=150, bbox_inches='tight')
print("图2已保存: ./tmp/linear_compare.png")

# ============ 打印真实数值（用大整数） ============
print("\n=== 真实数值（大整数，不溢出） ===")
print(f"{'n':>5} | {'n^100':>30} | {'2^n':>30}")
print("-" * 75)
for n_val in [1, 2, 3, 4, 5, 10, 20, 50, 100]:
    v1 = n_val ** 100
    v2 = 2 ** n_val
    s1 = f"{v1:.3e}" if v1 < 1e300 else f"{str(v1)[:10]}...({len(str(v1))}位)"
    s2 = f"{v2:.3e}" if v2 < 1e300 else f"{str(v2)[:10]}...({len(str(v2))}位)"
    print(f"{n_val:>5} | {s1:>30} | {s2:>30}")

print("\n=== 关键：n^100 的位数 ===")
for n_val in [2, 5, 10, 20, 50, 100]:
    digits = len(str(n_val ** 100))
    print(f"n={n_val:>3}: n^100 有 {digits} 位数字")
