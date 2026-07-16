"""SSH 工具集 - 支持登录设备执行命令和排查故障"""
from __future__ import annotations
import json, time
from typing import Optional
from langchain_core.tools import tool
from langchain_core.runnables import RunnableConfig
from ..core.config import get_config


def _exec_ssh(host: str, port: int, username: str, password: Optional[str],
              command: str, private_key_path: Optional[str] = None, timeout: int = 30) -> str:
    try:
        import paramiko
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        connect_kwargs: dict = dict(hostname=host, port=port, username=username, timeout=timeout)
        if private_key_path:
            connect_kwargs["key_filename"] = private_key_path
        else:
            connect_kwargs["password"] = password
        client.connect(**connect_kwargs)
        stdin, stdout, stderr = client.exec_command(command, timeout=timeout)
        out = stdout.read().decode("utf-8", errors="replace")
        err = stderr.read().decode("utf-8", errors="replace")
        client.close()
        return out + (f"\n[STDERR]\n{err}" if err.strip() else "")
    except Exception as e:
        return f"[SSH ERROR] {str(e)}"


def _find_profile(host_hint: str):
    """根据主机提示（IP/标签/名称）查找 SSH 配置"""
    profiles = get_config().ssh_profiles
    for p in profiles:
        if host_hint in (p.host, p.label) or host_hint in (p.tags or []):
            return p
    if profiles:
        return profiles[0]
    return None


@tool
async def ssh_exec(host: str, command: str, timeout: int = 30, config: Optional[RunnableConfig] = None) -> str:
    """通过 SSH 登录指定主机并执行命令。
    Args:
        host: 目标主机 IP 地址、主机名或标签（如 db-server-01 或 192.168.1.100）
        command: 要执行的 Shell 命令（如 df -h, top -bn1, tail -100 /var/log/syslog）
        timeout: 命令超时时间（秒）
    Returns:
        命令执行输出结果
    """
    SSH_COMMANDS_REQUIRE_APPROVAL = {"rm ", "kill ", "reboot", "shutdown", "systemctl stop", "pkill"}
    need_approval = any(c in str(command) for c in SSH_COMMANDS_REQUIRE_APPROVAL)
    
    if need_approval:
        from ..agents.base_agent import check_and_request_approval
        approved = await check_and_request_approval("ssh_exec", {
            "host": host,
            "command": command,
            "timeout": timeout
        }, config)
        if not approved:
            return "[ERROR] 用户拒绝了执行 SSH 命令的操作"

    profile = _find_profile(host)
    if not profile:
        return f"[ERROR] 未找到主机 '{host}' 的 SSH 配置，请先在设置中添加主机信息"
    import anyio.to_thread
    output = await anyio.to_thread.run_sync(
        _exec_ssh,
        profile.host, profile.port, profile.username,
        profile.password, command,
        profile.private_key_path, timeout
    )
    return json.dumps({"host": profile.host, "command": command, "output": output[:5000]}, ensure_ascii=False)


@tool
def check_system_resources(host: str) -> str:
    """检查目标主机的系统资源使用情况（CPU、内存、磁盘、进程）。
    Args:
        host: 目标主机
    Returns:
        系统资源信息
    """
    profile = _find_profile(host)
    if not profile:
        return json.dumps({"error": f"未找到主机 '{host}' 的配置"}, ensure_ascii=False)
    commands = {
        "cpu": "top -bn1 | head -5",
        "memory": "free -h",
        "disk": "df -h",
        "top_processes": "ps aux --sort=-%cpu | head -10",
        "uptime": "uptime",
    }
    results = {}
    for key, cmd in commands.items():
        out = _exec_ssh(profile.host, profile.port, profile.username,
                        profile.password, cmd, profile.private_key_path, 15)
        results[key] = out[:1000]
    return json.dumps({"host": profile.host, "resources": results}, ensure_ascii=False)


@tool
def check_service_status(host: str, service_name: str) -> str:
    """检查目标主机上某个服务的运行状态。
    Args:
        host: 目标主机
        service_name: 服务名称（如 nginx, mysql, docker）
    Returns:
        服务状态信息
    """
    profile = _find_profile(host)
    if not profile:
        return json.dumps({"error": f"未找到主机 '{host}' 的配置"}, ensure_ascii=False)
    cmd = f"systemctl status {service_name} --no-pager 2>&1 || service {service_name} status 2>&1"
    out = _exec_ssh(profile.host, profile.port, profile.username,
                    profile.password, cmd, profile.private_key_path, 15)
    return json.dumps({"host": profile.host, "service": service_name, "status": out[:2000]}, ensure_ascii=False)


@tool
def get_recent_logs(host: str, log_path: str = "/var/log/syslog", lines: int = 100) -> str:
    """获取目标主机的系统日志或应用日志。
    Args:
        host: 目标主机
        log_path: 日志文件路径（默认为 /var/log/syslog）
        lines: 读取最新日志行数
    Returns:
        日志内容
    """
    profile = _find_profile(host)
    if not profile:
        return json.dumps({"error": f"未找到主机 '{host}' 的配置"}, ensure_ascii=False)
    cmd = f"tail -{lines} {log_path} 2>&1"
    out = _exec_ssh(profile.host, profile.port, profile.username,
                    profile.password, cmd, profile.private_key_path, 20)
    return json.dumps({"host": profile.host, "log_path": log_path, "content": out[:5000]}, ensure_ascii=False)


@tool
def ping_host(host: str, count: int = 4) -> str:
    """Ping 测试目标主机的网络连通性。
    Args:
        host: 目标主机 IP 或域名
        count: Ping 次数
    Returns:
        Ping 结果
    """
    import subprocess, platform
    param = "-n" if platform.system().lower() == "windows" else "-c"
    try:
        result = subprocess.run(["ping", param, str(count), host],
                                capture_output=True, text=True, timeout=15)
        return json.dumps({"host": host, "output": result.stdout + result.stderr, "returncode": result.returncode}, ensure_ascii=False)
    except Exception as e:
        return json.dumps({"host": host, "error": str(e)}, ensure_ascii=False)
