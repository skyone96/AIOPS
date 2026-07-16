"""后端服务启动入口 - 支持自动寻找可用端口"""
import argparse
import socket
import sys


def find_free_port(start: int = 18765, attempts: int = 20) -> int:
    """从 start 开始寻找第一个可用端口"""
    for port in range(start, start + attempts):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    raise RuntimeError(f"No free port found in range {start}-{start + attempts}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="AIOps Agent Backend")
    parser.add_argument("--port", type=int, default=18765)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--auto-port", action="store_true",
                        help="Automatically find a free port if default is busy")
    args = parser.parse_args()

    port = args.port
    if args.auto_port:
        port = find_free_port(args.port)
    else:
        # 验证端口是否可用
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind((args.host, port))
            except OSError:
                # 端口被占用，自动寻找下一个
                port = find_free_port(args.port + 1)

    # 在 stdout 输出可解析的端口信息（Electron 主进程会读取这行）
    print(f"AIOPS_BACKEND_PORT={port}", flush=True)

    import app.main
    import uvicorn
    uvicorn.run(
        app.main.app,
        host=args.host,
        port=port,
        reload=False,
        log_level="info",
    )
