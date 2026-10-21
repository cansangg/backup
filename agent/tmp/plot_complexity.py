#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
绘制 n^100 与 2^n 的对比图，直观展示多项式 vs 指数
"""
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

# 设置中文字体
plt.rcParams['font.sans-serif'] = ['DejaVu Sans']
plt.rcParams['axes.unicode_minus'] = False

# ============ 图1：线性坐标（看交叉点） ============
fig, axes = plt.subplots(1, 2, figsize=(16, 6))

# 数据范围：n 从 0 到 2000
n = np.linspace(0, 2000, 2000)

# 为避免溢出，用对数计算
# n^100 和 2^n 都很大，用 log 空间计算再转换
# 但为了画图，我们分段处理

# 计算 log10(n^100) = 100*log10(n)
# 计算 log10(2^n) = n*log10(2)
n_pos = n[n > 0]
log_n100 = 100 * np.log10(n_pos)
log_2n = n_pos * np.log10(2)

# 找交叉点：100*log10(n) = n*log10(2)
# 即 100*ln(n)/ln(10) = n*ln(2)/ln(10)
# 100*ln(n) = n*ln(2)
# 数值求解
from scipy.optimize import brentq
def f(x):
    return 100 * np.log(x) - x * np.log(2)

# 找两个交叉点（n^100 先大于 2^n，后小于）
# 在 n=1 附近：100*ln(1)=0, 1*ln2=0.69 -> f(1)=-0.69
# n=2: 100*0.693 - 2*0.693 = 69.3-1.39=67.9 >0
# 所以第一个交叉点在 (1,2) 之间
x1 = brentq(f, 1.0001, 2)
# 第二个交叉点：n 很大时 2^n 反超
# n=1000: 100*6.9=690, 1000*0.693=693 -> 接近
# n=996: 100*6.904=690.4, 996*0.693=690.3
x2 = brentq(f, 900, 1100)

print(f"交叉点1: n ≈ {x1:.4f}")
print(f"交叉点2: n ≈ {x2:.4f}")

# ============ 左图：对数坐标（log10） ============
ax = axes[0]
n_plot = np.linspace(1, 2000, 2000)
log_n100_plot = 100 * np.log10(n_plot)
log_2n_plot = n_plot * np.log10(2)

ax.plot(n_plot, log_n100_plot, 'b-', linewidth=2.5, label=r'$n^{100}$  (polynomial)')
ax.plot(n_plot, log_2n_plot, 'r-', linewidth=2.5, label=r'$2^n$  (exponential)')

# 标注交叉点
ax.axvline(x1, color='gray', linestyle='--', alpha=0.6)
ax.axvline(x2, color='gray', linestyle='--', alpha=0.6)
ax.plot(x1, 100*np.log10(x1), 'ko', markersize=10)
ax.plot(x2, 100*np.log10(x2), 'ko', markersize=10)
ax.annotate(f'crossing 1\nn≈{x1:.2f}', xy=(x1, 100*np.log10(x1)),
            xytext=(x1+150, 100*np.log10(x1)-100),
            fontsize=11, arrowprops=dict(arrowstyle='->', color='black'))
ax.annotate(f'crossing 2\nn≈{x2:.0f}', xy=(x2, 100*np.log10(x2)),
            xytext=(x2-500, 100*np.log10(x2)+80),
            fontsize=11, arrowprops=dict(arrowstyle='->', color='black'))

ax.set_xlabel('n (input size)', fontsize=13)
ax.set_ylabel(r'$\log_{10}(\text{operations})$', fontsize=13)
ax.set_title(r'Log-scale: $n^{100}$ vs $2^n$', fontsize=15, fontweight='bold')
ax.legend(fontsize=12, loc='upper left')
ax.grid(True, alpha=0.3)

# ============ 右图：放大交叉点2附近 ============
ax = axes[1]
n_zoom = np.linspace(950, 1050, 1000)
log_n100_zoom = 100 * np.log10(n_zoom)
log_2n_zoom = n_zoom * np.log10(2)

ax.plot(n_zoom, log_n100_zoom, 'b-', linewidth=2.5, label=r'$n^{100}$')
ax.plot(n_zoom, log_2n_zoom, 'r-', linewidth=2.5, label=r'$2^n$')
ax.axvline(x2, color='gray', linestyle='--', alpha=0.6)
ax.plot(x2, 100*np.log10(x2), 'ko', markersize=12)
ax.annotate(f'crossing 2\nn≈{x2:.1f}', xy=(x2, 100*np.log10(x2)),
            xytext=(x2-40, 100*np.log10(x2)+15),
            fontsize=12, arrowprops=dict(arrowstyle='->', color='black'))

ax.set_xlabel('n (input size)', fontsize=13)
ax.set_ylabel(r'$\log_{10}(\text{operations})$', fontsize=13)
ax.set_title(r'Zoom near crossing 2 (n≈996)', fontsize=15, fontweight='bold')
ax.legend(fontsize=12)
ax.grid(True, alpha=0.3)

plt.tight_layout()
plt.savefig('./tmp/complexity_compare.png', dpi=150, bbox_inches='tight')
print("图1已保存: ./tmp/complexity_compare.png")

# ============ 图2：实际数值对比（分段，避免溢出） ============
fig2, ax2 = plt.subplots(figsize=(14, 7))

# 用 log10 值直接画，展示"谁更大"
n_range = np.linspace(1, 1200, 1200)
log_n100 = 100 * np.log10(n_range)
log_2n = n_range * np.log10(2)

# 填充区域
ax2.fill_between(n_range, log_n100, log_2n,
                 where=(log_n100 >= log_2n), color='blue', alpha=0.15,
                 label=r'$n^{100} > 2^n$')
ax2.fill_between(n_range, log_n100, log_2n,
                 where=(log_n100 < log_2n), color='red', alpha=0.15,
                 label=r'$2^n > n^{100}$')

ax2.plot(n_range, log_n100, 'b-', linewidth=2.5, label=r'$n^{100}$')
ax2.plot(n_range, log_2n, 'r-', linewidth=2.5, label=r'$2^n$')

ax2.axvline(x1, color='gray', linestyle='--', alpha=0.7)
ax2.axvline(x2, color='gray', linestyle='--', alpha=0.7)
ax2.plot([x1, x2], [100*np.log10(x1), 100*np.log10(x2)], 'ko', markersize=10)

ax2.annotate(f'n≈{x1:.2f}', xy=(x1, 100*np.log10(x1)),
             xytext=(x1+80, 100*np.log10(x1)-150),
             fontsize=12, arrowprops=dict(arrowstyle='->', color='black'))
ax2.annotate(f'n≈{x2:.0f}', xy=(x2, 100*np.log10(x2)),
             xytext=(x2-350, 100*np.log10(x2)+100),
             fontsize=12, arrowprops=dict(arrowstyle='->', color='black'))

ax2.set_xlabel('n (input size)', fontsize=14)
ax2.set_ylabel(r'$\log_{10}(\text{operations})$', fontsize=14)
ax2.set_title(r'$n^{100}$ vs $2^n$: who is bigger? (log scale)', fontsize=16, fontweight='bold')
ax2.legend(fontsize=12, loc='upper left')
ax2.grid(True, alpha=0.3)

plt.tight_layout()
plt.savefig('./tmp/complexity_regions.png', dpi=150, bbox_inches='tight')
print("图2已保存: ./tmp/complexity_regions.png")

# ============ 打印关键数值 ============
print("\n=== 关键数值对比 ===")
print(f"{'n':>6} | {'log10(n^100)':>15} | {'log10(2^n)':>15} | {'谁更大':>10}")
print("-" * 60)
for n_val in [1, 2, 5, 10, 50, 100, 500, 996, 1000, 1100, 2000]:
    l1 = 100 * np.log10(n_val) if n_val > 0 else 0
    l2 = n_val * np.log10(2)
    who = "n^100" if l1 > l2 else "2^n"
    print(f"{n_val:>6} | {l1:>15.2f} | {l2:>15.2f} | {who:>10}")

print(f"\n交叉点1: n ≈ {x1:.4f}")
print(f"交叉点2: n ≈ {x2:.4f}")
print("\n结论：")
print(f"  - 当 1 < n < {x1:.2f} 时，2^n > n^100")
print(f"  - 当 {x1:.2f} < n < {x2:.0f} 时，n^100 > 2^n")
print(f"  - 当 n > {x2:.0f} 时，2^n > n^100（指数最终反超！）")
