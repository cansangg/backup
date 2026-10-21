#!/usr/bin/env bash
# ============================================================
#  一键测试脚本：REST API + WebSocket + 前端集成
#  用法: ./test.sh [端口]
# ============================================================
set -uo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"
PORT="${1:-8899}"
BASE="http://127.0.0.1:${PORT}"

G='\033[0;32m'; R='\033[0;31m'; Y='\033[1;33m'; C='\033[0;36m'; N='\033[0m'
PASS=0; FAIL=0
ok(){ echo -e "  ${G}✅${N} $1"; PASS=$((PASS+1)); }
no(){ echo -e "  ${R}❌${N} $1"; FAIL=$((FAIL+1)); }

PY="python3"; [ -x ".venv/bin/python" ] && PY=".venv/bin/python"

echo -e "${C}══════════ Grand Piano Studio 测试套件 ══════════${N}\n"

# ---------- 1. 服务健康 ----------
echo -e "${Y}[1] 服务健康检查${N}"
H=$(curl -s -m 5 "${BASE}/api/health" || echo "")
if echo "$H" | grep -q '"status":"ok"'; then ok "健康检查 /api/health"; else no "健康检查失败（服务未启动？）"; fi

# ---------- 2. 静态资源 ----------
echo -e "\n${Y}[2] 静态资源${N}"
for path in "/" "/css/style.css" "/js/app.js" "/js/audio-engine.js" "/js/keymap.js" "/js/visualizer.js" "/vendor/socket.io.min.js"; do
  code=$(curl -s -m 5 -o /dev/null -w "%{http_code}" "${BASE}${path}")
  [ "$code" = "200" ] && ok "GET ${path} → 200" || no "GET ${path} → ${code}"
done

# ---------- 3. REST API ----------
echo -e "\n${Y}[3] REST API（键位预设）${N}"
SAVE=$(curl -s -m 5 -X POST "${BASE}/api/presets" -H "Content-Type: application/json" \
  -d '{"name":"自动化测试","keymap":{"60":"q","62":"w"},"settings":{"timbre":"grand"}}')
echo "$SAVE" | grep -q '"ok":true' && ok "POST /api/presets 保存" || no "保存失败: $SAVE"
curl -s -m 5 "${BASE}/api/presets" | grep -q '"ok":true' && ok "GET /api/presets 列表" || no "列表失败"
curl -s -m 5 "${BASE}/api/presets/%E8%87%AA%E5%8A%A8%E5%8C%96%E6%B5%8B%E8%AF%95" | grep -q '"ok":true' && ok "GET /api/presets/<id> 加载" || no "加载失败"
curl -s -m 5 -X DELETE "${BASE}/api/presets/%E8%87%AA%E5%8A%A8%E5%8C%96%E6%B5%8B%E8%AF%95" | grep -q '"ok":true' && ok "DELETE /api/presets/<id> 删除" || no "删除失败"

# ---------- 4. Socket.IO 握手 ----------
echo -e "\n${Y}[4] Socket.IO 握手${N}"
HS=$(curl -s -m 5 "${BASE}/socket.io/?EIO=4&transport=polling")
echo "$HS" | grep -q '"sid"' && ok "Engine.IO 握手成功" || no "握手失败: $HS"

# ---------- 5. WebSocket 端到端 ----------
echo -e "\n${Y}[5] WebSocket 实时协作${N}"
if [ -f tests/test_ws.py ]; then
  if $PY tests/test_ws.py >/tmp/ws_test.log 2>&1; then ok "双客户端房间/音符/聊天广播"; else no "WebSocket 测试失败（见 /tmp/ws_test.log）"; fi
else
  no "tests/test_ws.py 不存在"
fi

# ---------- 5.5 序列 API（MySQL） ----------
echo -e "\n${Y}[5.5] 序列 API（MySQL 持久化）${N}"
if [ -f tests/test_sequences.py ]; then
  if $PY tests/test_sequences.py >/tmp/seq_test.log 2>&1; then
    N_SEQ=$(grep -c "✅" /tmp/seq_test.log)
    ok "序列 CRUD 测试通过（${N_SEQ} 项）"
  else
    no "序列测试失败（见 /tmp/seq_test.log）"
  fi
else
  no "tests/test_sequences.py 不存在"
fi

# ---------- 5.8 余音效果 ----------
echo -e "\n${Y}[5.8] 余音已移除（松键即静音）${N}"
if command -v node >/dev/null 2>&1 && [ -f tests/test_tail.js ]; then
  if node tests/test_tail.js >/tmp/tail_test.log 2>&1; then
    ok "余音已移除：松键即静音，无起音"
  else
    no "余音测试失败（见 /tmp/tail_test.log）"
  fi
else
  echo -e "  ${Y}⚠${N}  跳过（未安装 node）"
fi

# ---------- 5.9 长序列支持 ----------
echo -e "\n${Y}[5.9] 长序列支持（3分钟+）${N}"
if command -v node >/dev/null 2>&1 && [ -f tests/test_longseq.js ]; then
  if node tests/test_longseq.js >/tmp/longseq_test.log 2>&1; then
    ok "长序列支持验证通过（12 项）"
  else
    no "长序列测试失败（见 /tmp/longseq_test.log）"
  fi
else
  echo -e "  ${Y}⚠${N}  跳过（未安装 node）"
fi

# ---------- 5.92 序列可视性 ----------
echo -e "\n${Y}[5.92] 序列可视性（3分钟完整显示）${N}"
if command -v node >/dev/null 2>&1 && [ -f tests/test_seq_visible.js ]; then
  if node tests/test_seq_visible.js >/tmp/seqvis_test.log 2>&1; then
    ok "3分钟序列可完整显示"
  else
    no "序列可视性测试失败（见 /tmp/seqvis_test.log）"
  fi
else
  echo -e "  ${Y}⚠${N}  跳过（未安装 node）"
fi

# ---------- 5.95 余音起音 ----------
echo -e "\n${Y}[5.95] 余音移除（无起音）${N}"
if command -v node >/dev/null 2>&1 && [ -f tests/test_tail_attack.js ]; then
  if node tests/test_tail_attack.js >/tmp/tailattack_test.log 2>&1; then
    ok "余音已彻底移除，无起音"
  else
    no "余音起音测试失败（见 /tmp/tailattack_test.log）"
  fi
else
  echo -e "  ${Y}⚠${N}  跳过（未安装 node）"
fi

# ---------- 5.97 序列编辑器 3分钟 + 滚动导航 ----------
echo -e "\n${Y}[5.97] 序列编辑器（3分钟+ / 底部滚动导航）${N}"
if command -v node >/dev/null 2>&1 && [ -f tests/test_editor_scroll.js ]; then
  if node tests/test_editor_scroll.js >/tmp/edscroll_test.log 2>&1; then
    ok "3分钟时长 + 底部滚动条导航验证通过"
  else
    no "序列编辑器滚动测试失败（见 /tmp/edscroll_test.log）"
  fi
else
  echo -e "  ${Y}⚠${N}  跳过（未安装 node）"
fi

# ---------- 5.975 滚动条误添加音符修复 ----------
echo -e "\n${Y}[5.975] 滚动条拖动不误添加音符${N}"
if command -v node >/dev/null 2>&1 && [ -f tests/test_scrollbar_no_add.js ]; then
  if node tests/test_scrollbar_no_add.js >/tmp/scrollbar_test.log 2>&1; then
    ok "按住滚动条不再误添加音符"
  else
    no "滚动条误添加测试失败（见 /tmp/scrollbar_test.log）"
  fi
else
  echo -e "  ${Y}⚠${N}  跳过（未安装 node）"
fi

# ---------- 5.98 真实流程（完整加载前端 JS）----------
echo -e "\n${Y}[5.98] 真实流程（余音已移除 + 3分钟编辑器）${N}"
if command -v node >/dev/null 2>&1 && [ -f tests/test_real_flow.js ]; then
  if node tests/test_real_flow.js >/tmp/realflow_test.log 2>&1; then
    ok "真实流程验证通过（余音已移除 + 3分钟编辑器）"
  else
    no "真实流程测试失败（见 /tmp/realflow_test.log）"
  fi
else
  echo -e "  ${Y}⚠${N}  跳过（未安装 node）"
fi

# ---------- 5.99 鼠标点击琴键 + 键位设置 ----------
echo -e "\n${Y}[5.99] 鼠标点击琴键释放 + 自定义键位设置${N}"
if command -v node >/dev/null 2>&1 && [ -f tests/test_mouse_keymap.js ]; then
  if node tests/test_mouse_keymap.js >/tmp/mousekeymap_test.log 2>&1; then
    ok "鼠标点击琴键正确释放 + 键位设置可用"
  else
    no "鼠标/键位测试失败（见 /tmp/mousekeymap_test.log）"
  fi
else
  echo -e "  ${Y}⚠${N}  跳过（未安装 node）"
fi

# ---------- 5.995 序列编辑器纵向滚动 ----------
echo -e "\n${Y}[5.995] 序列编辑器纵向滚动（查看所有音高）${N}"
if command -v node >/dev/null 2>&1 && [ -f tests/test_vscroll.js ]; then
  if node tests/test_vscroll.js >/tmp/vscroll_test.log 2>&1; then
    ok "纵向滚动可查看所有音高（C2~C7）"
  else
    no "纵向滚动测试失败（见 /tmp/vscroll_test.log）"
  fi
else
  echo -e "  ${Y}⚠${N}  跳过（未安装 node）"
fi

# ---------- 6. 前端集成 ----------
echo -e "\n${Y}[6] 前端集成（jsdom）${N}"
if command -v node >/dev/null 2>&1 && [ -f tests/test_frontend.js ]; then
  if node tests/test_frontend.js >/tmp/fe_test.log 2>&1; then
    N_OK=$(grep -c "✅" /tmp/fe_test.log)
    ok "前端集成测试通过（${N_OK} 项）"
  else
    no "前端测试失败（见 /tmp/fe_test.log）"
  fi
else
  echo -e "  ${Y}⚠${N}  跳过（未安装 node 或测试文件缺失）"
fi

# ---------- 汇总 ----------
echo ""
echo -e "${C}══════════════════════════════════════════════════${N}"
echo -e "  通过: ${G}${PASS}${N}    失败: ${R}${FAIL}${N}"
if [ "$FAIL" -eq 0 ]; then
  echo -e "  ${G}🎉 全部测试通过！${N}"
  exit 0
else
  echo -e "  ${R}⚠️  存在失败项${N}"
  exit 1
fi
