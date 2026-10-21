import os
import sys
import json
import subprocess
import signal
import requests
from openai import OpenAI

# ==========================================
# 1. 本地工具：在指定路径创建文件并写入内容
# ==========================================
def create_local_file(filename: str, content: str) -> str:
    print(f"\n[ Python 系统提示: 正在为大模型写入文件: {filename} ]")
    try:
        os.makedirs(os.path.dirname(os.path.abspath(filename)), exist_ok=True)
        with open(filename, 'w', encoding='utf-8') as f:
            f.write(content)
        if filename.endswith(".sh") or filename.endswith(".py"):
            os.chmod(filename, 0o755)
        return f"成功：文件 {filename} 已成功创建并写入内容。"
    except Exception as e:
        return f"失败：文件操作异常 - {str(e)}"

# ==========================================
# 2. 本地工具：底层子进程终端执行（带超时和进程组隔离）
# ==========================================
def execute_command(command: str, timeout: int = 30) -> str:
    print(f"\n[ Python 系统提示: 正在执行大模型下达的终端命令: \n{command}\n]")
    
    # 启发式：如果是可能长期运行的命令，且没有后台/超时标记，则自动加上 timeout
    risky_keywords = ['node ', 'python ', 'npm run', 'serve', 'watch', 'tail -f', 'sleep ']
    if any(k in command for k in risky_keywords) and '&' not in command and 'nohup' not in command and 'timeout' not in command:
        command = f"timeout {timeout}s {command}"
        print(f"[ 🛡️ 自动添加 timeout 保护: {command} ]")
    
    try:
        result = subprocess.run(
            command,
            shell=True,
            capture_output=True,
            text=True,
            timeout=timeout,
            start_new_session=True
        )
        output = result.stdout + result.stderr
        exit_code = result.returncode
        print(f"[ 🖥️ 终端执行完毕，返回码: {exit_code} ]")
        
        if not output.strip():
            return "命令执行成功，无输出。" if exit_code == 0 else f"执行失败，返回码: {exit_code}"
        
        if len(output) > 4000:
            output = output[:4000] + "\n...[输出过长截断]..."
        return f"终端输出结果 (返回码 {exit_code}):\n{output}"
    except subprocess.TimeoutExpired as e:
        try:
            os.killpg(os.getpgid(e.pid), signal.SIGKILL)
        except Exception:
            pass
        return f"命令执行超时（>{timeout}s），已强制终止。如果是长期运行的服务，请使用 nohup ... & 放后台运行。"
    except KeyboardInterrupt:
        return "命令被手动中断（Ctrl+C），但 agent 继续运行。"
    except Exception as e:
        return f"执行崩溃: {str(e)}"

# ==========================================
# 3. 网络工具：安全的网络测试工具
# ==========================================
def send_network_request(url: str, method: str = "GET", body: str = "", headers: list = None) -> str:
    print(f"\n[ Python 系统提示: 大模型调用网络工具: {method} -> {url} ]")
    try:
        headers_dict = {}
        if headers:
            for h in headers:
                if ':' in h:
                    k, v = h.split(':', 1)
                    headers_dict[k.strip()] = v.strip()
        
        proxies = {
            "http": os.environ.get("http_proxy") or os.environ.get("HTTP_PROXY"),
            "https": os.environ.get("https_proxy") or os.environ.get("HTTPS_PROXY"),
        }
        
        req_kwargs = {"timeout": 30}
        if any(proxies.values()): req_kwargs["proxies"] = proxies
        if headers_dict: req_kwargs["headers"] = headers_dict
        if body: req_kwargs["data"] = body.encode('utf-8')
        
        response = requests.request(method, url, **req_kwargs)
        output = response.text
        
        if len(output) > 4000:
            output = output[:4000] + "\n...[网络响应过长已被截断]..."
        return f"网络响应内容 (状态码 {response.status_code}):\n{output}"
    except Exception as e:
        return f"网络请求失败: {str(e)}"

# ==========================================
# 4. 子 Agent 工具：递归启动自身解决复杂任务（带超时）
# ==========================================
def subagent(task: str, timeout: int = 300) -> str:
    print(f"\n[ Python 系统提示: 正在启动子 Agent 执行任务: {task} ]")
    try:
        script_name = sys.argv[0]
        result = subprocess.run(
            [sys.executable, script_name, task],
            capture_output=True,
            text=True,
            timeout=timeout,
            start_new_session=True
        )
        output = result.stdout + result.stderr
        if len(output) > 4000:
            output = output[-4000:]
        return f"子 Agent 执行完毕。输出:\n{output}"
    except subprocess.TimeoutExpired:
        return f"子 Agent 执行超时（>{timeout}s），已强制终止。"
    except Exception as e:
        return f"子 Agent 启动失败: {str(e)}"

# ==========================================
# 核心映射字典
# ==========================================
AVAILABLE_TOOLS = {
    "create_local_file": create_local_file,
    "execute_command": execute_command,
    "send_network_request": send_network_request,
    "subagent": subagent
}

# ==========================================
# 工具 Schema 描述
# ==========================================
TOOLS_SCHEMA = [
    {
        "type": "function",
        "function": {
            "name": "create_local_file",
            "description": "在本地写入文件。系统会自动创建多级文件夹。",
            "parameters": {
                "type": "object",
                "properties": {
                    "filename": {"type": "string", "description": "文件相对路径"},
                    "content": {"type": "string", "description": "要写入的内容"}
                },
                "required": ["filename", "content"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "execute_command",
            "description": "执行 Bash 命令，返回终端输出与状态码。默认超时 30 秒，超时会强制终止。长期运行的服务请用 nohup ... & 放后台。",
            "parameters": {
                "type": "object",
                "properties": {
                    "command": {"type": "string", "description": "要执行的命令"}
                },
                "required": ["command"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "send_network_request",
            "description": "向指定 URL 发送 HTTP 请求并获取响应内容。【注意：已底层内置宿主机翻墙代理，支持直接访问外网】",
            "parameters": {
                "type": "object",
                "properties": {
                    "url": {"type": "string", "description": "目标 URL"},
                    "method": {"type": "string", "description": "HTTP 方法, 如 GET, POST"},
                    "body": {"type": "string", "description": "请求体(纯文本或JSON字符串)"},
                    "headers": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "请求头, 例如 ['Content-Type: application/json']"
                    }
                },
                "required": ["url"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "subagent",
            "description": "当任务过于复杂时，调用此工具启动一个子 Agent 来执行指定的子任务。子 Agent 会独立运行并返回结果。",
            "parameters": {
                "type": "object",
                "properties": {
                    "task": {"type": "string", "description": "要交给子 Agent 执行的具体子任务描述"}
                },
                "required": ["task"]
            }
        }
    }
]

# ==========================================
# 主程序入口
# ==========================================
def main():
    API_KEY = "sk-4834b84eee014850be1f0e16977c048c"  # 请尽快更换为你自己的 Key
    BASE_URL = "https://api.deepseek.com"
    MODEL = "deepseek-chat"

    client = OpenAI(api_key=API_KEY, base_url=BASE_URL)

    strict_prompt = (
        "【系统强制指令】：你是一个运行在 Linux/WSL 环境下的顶级全自动 Python AI 工程师。你必须亲自操作宿主机来满足用户的需求！\n\n"
        "【执行法则】：\n"
        "1. 使用 `create_local_file` 创建所需的所有代码或资源。\n"
        "2. 使用 `execute_command` 执行所有 Bash 命令（编译、安装包、运行等）。注意：如果遇到网络阻塞，请自行在命令前加上系统代理变量。\n"
        "3. 如需请求 API、测试后端接口或爬取网页，请直接调用 `send_network_request` 工具！\n"
        "4. 遇到 Error 必须自我修改修复，直到成功为止。\n"
        "5. 最终交付：如果用户需求需要结果文件，必须生成并执行一个启动脚本。\n"
        "6. 任务拆分：当你认为某个任务过于复杂时，你可以把任务拆为若干子任务，并通过 `subagent` 调用子 Agent 执行。\n"
        "7. 执行命令时，如果命令是运行服务、守护进程或可能长期不返回的脚本，必须用 `nohup xxx > /tmp/xxx.log 2>&1 &` 放后台运行，并返回 PID；普通命令前台运行，系统会自动超时终止（默认 30 秒）。\n"
        "./tmp/是你的临时工作目录（注意是./tmp不是/tmp，也就是说是当前目录的tmp文件夹）"
        "现在访问不了外网，google搜索会失败，若涉及当前时间则自己查"
        "收到复杂需求时，先用文字列出完整步骤清单，再逐步执行。每完成一步，标记 [已完成]，然后继续下一步。如果中途发现计划不对，重新列出新计划。"
    )

    messages = [{"role": "system", "content": strict_prompt}]

    if len(sys.argv) > 1:
        task = sys.argv[1]
        print(f"🤖 [子 Agent] 接收到任务: {task}")
        messages.append({"role": "user", "content": task})
        run_agent_loop(client, MODEL, messages)
        return

    print("========================================")
    print(" 🚀 顶级多模态全自动 Python AI 工程师 Agent 启动！(输入 'exit' 退出)")
    print("========================================")
    
    while True:
        try:
            user_input = input("\n请下达需求：")
            if user_input.strip().lower() in ['exit', 'quit']:
                print("👋 再见！")
                break
            if not user_input.strip():
                continue

            messages.append({"role": "user", "content": user_input})
            run_agent_loop(client, MODEL, messages)
            
        except KeyboardInterrupt:
            print("\n👋 强制退出。")
            break

def run_agent_loop(client, MODEL, messages):
    """处理大模型工具调用的核心循环"""
    try:
        while True:
            response = client.chat.completions.create(
                model=MODEL,
                messages=messages,
                tools=TOOLS_SCHEMA,
                tool_choice="auto",
                temperature=0.0
            )
            
            choice = response.choices[0]
            message = choice.message
            messages.append(message)

            if choice.finish_reason == "tool_calls" or message.tool_calls:
                for tool_call in message.tool_calls:
                    func_name = tool_call.function.name
                    result_data = ""
                    
                    try:
                        func_args = json.loads(tool_call.function.arguments)
                        if func_name in AVAILABLE_TOOLS:
                            result_data = AVAILABLE_TOOLS[func_name](**func_args)
                        else:
                            result_data = f"Error: 未知调用：{func_name}"
                            
                    except json.JSONDecodeError as e:
                        result_data = f"系统报错: 你的 arguments 不是合法的 JSON 格式，存在语法错误或换行转义问题。请自我检查并重新输出！报错详情: {str(e)}"
                    except Exception as e:
                        result_data = f"系统报错: 工具执行内部崩溃: {str(e)}"
                    
                    messages.append({
                        "role": "tool",
                        "tool_call_id": tool_call.id,
                        "name": func_name,
                        "content": str(result_data)
                    })
                print("[🔄] 本地操作完毕，AI 正在自动思考下一步...\n")
                
            else:
                if message.content:
                    print(f"\n🎉 AI 交付结果: \n{message.content}\n")
                else:
                    print("\n✅ 当前步骤操作结束。")
                break 
                
    except Exception as e:
        print(f"\n🔥 引擎崩溃: {e}")
        if messages and getattr(messages[-1], "role", "") == "assistant" and getattr(messages[-1], "tool_calls", None):
            messages.pop()

if __name__ == "__main__":
    main()