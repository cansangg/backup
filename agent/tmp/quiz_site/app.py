# -*- coding: utf-8 -*-
"""
模拟在线答题网站 (QuizMaster)
- 登录 -> 答题 -> 提交 -> 成绩
- 题目通过 /api/questions 动态下发
- 答案校验在服务端 /api/submit
"""
import random
import string
from flask import Flask, request, session, jsonify, render_template_string, redirect, url_for

app = Flask(__name__)
app.secret_key = "quizmaster-secret-key-2024"

# ---------------- 题库 ----------------
QUESTION_BANK = [
    {"id": 1, "q": "Python 中用于定义函数的关键字是？",
     "options": ["func", "def", "function", "define"], "answer": "def"},
    {"id": 2, "q": "HTTP 状态码 404 表示？",
     "options": ["服务器内部错误", "请求成功", "资源未找到", "权限不足"], "answer": "资源未找到"},
    {"id": 3, "q": "下列哪个不是 Python 的内置数据类型？",
     "options": ["list", "dict", "array", "tuple"], "answer": "array"},
    {"id": 4, "q": "SQL 中用于查询数据的关键字是？",
     "options": ["SELECT", "GET", "FETCH", "QUERY"], "answer": "SELECT"},
    {"id": 5, "q": "Linux 中查看当前目录的命令是？",
     "options": ["ls", "pwd", "cd", "dir"], "answer": "pwd"},
    {"id": 6, "q": "HTML 中用于创建超链接的标签是？",
     "options": ["<link>", "<a>", "<href>", "<url>"], "answer": "<a>"},
    {"id": 7, "q": "二进制 1010 对应的十进制是？",
     "options": ["8", "10", "12", "14"], "answer": "10"},
    {"id": 8, "q": "Git 中提交代码的命令是？",
     "options": ["git push", "git commit", "git add", "git pull"], "answer": "git commit"},
]

# 每个 session 的题目顺序（简单起见固定）
def get_questions():
    return QUESTION_BANK

# ---------------- 页面模板 ----------------
LOGIN_PAGE = """
<!DOCTYPE html><html><head><meta charset="utf-8"><title>QuizMaster 登录</title>
<style>
body{font-family:Arial;background:#1e293b;display:flex;justify-content:center;align-items:center;height:100vh;margin:0}
.box{background:#fff;padding:40px;border-radius:12px;width:320px;box-shadow:0 10px 30px rgba(0,0,0,.3)}
h2{text-align:center;color:#1e293b}
input{width:100%;padding:10px;margin:8px 0;border:1px solid #cbd5e1;border-radius:6px;box-sizing:border-box}
button{width:100%;padding:12px;background:#3b82f6;color:#fff;border:none;border-radius:6px;font-size:16px;cursor:pointer}
button:hover{background:#2563eb}
.tip{color:#64748b;font-size:12px;text-align:center;margin-top:10px}
</style></head><body>
<div class="box">
<h2>🎯 QuizMaster</h2>
<form method="post" action="/login">
<input name="username" placeholder="用户名" value="student" required>
<input name="password" type="password" placeholder="密码" value="123456" required>
<button type="submit">登 录</button>
</form>
<div class="tip">演示账号: student / 123456</div>
</div></body></html>
"""

QUIZ_PAGE = """
<!DOCTYPE html><html><head><meta charset="utf-8"><title>QuizMaster 答题</title>
<style>
body{font-family:Arial;background:#f1f5f9;margin:0;padding:20px}
.container{max-width:720px;margin:0 auto}
.header{background:#3b82f6;color:#fff;padding:16px 24px;border-radius:10px 10px 0 0;display:flex;justify-content:space-between}
.card{background:#fff;padding:24px;border-radius:0 0 10px 10px;box-shadow:0 4px 12px rgba(0,0,0,.08)}
.q{margin-bottom:24px;padding-bottom:16px;border-bottom:1px solid #e2e8f0}
.q-title{font-weight:bold;color:#1e293b;margin-bottom:10px}
.opt{display:block;padding:10px 14px;margin:6px 0;border:1px solid #cbd5e1;border-radius:8px;cursor:pointer;transition:.2s}
.opt:hover{background:#eff6ff;border-color:#3b82f6}
.opt input{margin-right:10px}
.submit{width:100%;padding:14px;background:#22c55e;color:#fff;border:none;border-radius:8px;font-size:16px;cursor:pointer;margin-top:10px}
.submit:hover{background:#16a34a}
</style></head><body>
<div class="container">
<div class="header"><span>📝 在线答题</span><span id="user">用户: {{user}}</span></div>
<div class="card">
<form id="quizForm">
{% for q in questions %}
<div class="q">
<div class="q-title">{{loop.index}}. {{q.q}}</div>
{% for opt in q.options %}
<label class="opt"><input type="radio" name="q{{q.id}}" value="{{opt}}">{{opt}}</label>
{% endfor %}
</div>
{% endfor %}
<button type="button" class="submit" onclick="submitQuiz()">提交答卷</button>
</form>
</div></div>
<script>
function submitQuiz(){
  const form=document.getElementById('quizForm');
  const data={};
  new FormData(form).forEach((v,k)=>{data[k]=v;});
  fetch('/api/submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
    .then(r=>r.json()).then(res=>{
      document.body.innerHTML='<div style="text-align:center;padding:80px;font-family:Arial">'
        +'<h1>🎉 提交成功</h1><h2>得分: '+res.score+' / '+res.total+'</h2>'
        +'<p>正确率: '+res.rate+'%</p></div>';
    });
}
</script></body></html>
"""

RESULT_PAGE = """
<!DOCTYPE html><html><head><meta charset="utf-8"><title>成绩</title></head>
<body style="font-family:Arial;text-align:center;padding:60px">
<h1>🎉 成绩单</h1><h2>得分: {{score}} / {{total}}</h2>
<p>正确率: {{rate}}%</p><a href="/quiz">再答一次</a>
</body></html>
"""

# ---------------- 路由 ----------------
@app.route("/")
def index():
    return redirect(url_for("login"))

@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        u = request.form.get("username")
        p = request.form.get("password")
        if u and p:
            session["user"] = u
            return redirect(url_for("quiz"))
        return "登录失败", 401
    return render_template_string(LOGIN_PAGE)

@app.route("/quiz")
def quiz():
    if "user" not in session:
        return redirect(url_for("login"))
    return render_template_string(QUIZ_PAGE, user=session["user"], questions=get_questions())

@app.route("/api/questions")
def api_questions():
    """题目 API（不含答案）"""
    qs = [{"id": q["id"], "q": q["q"], "options": q["options"]} for q in get_questions()]
    return jsonify(qs)

@app.route("/api/submit", methods=["POST"])
def api_submit():
    data = request.get_json(force=True)
    score = 0
    total = len(QUESTION_BANK)
    detail = []
    for q in QUESTION_BANK:
        key = f"q{q['id']}"
        chosen = data.get(key)
        ok = (chosen == q["answer"])
        if ok:
            score += 1
        detail.append({"id": q["id"], "chosen": chosen, "correct": q["answer"], "ok": ok})
    rate = round(score / total * 100, 1)
    return jsonify({"score": score, "total": total, "rate": rate, "detail": detail})

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
