"""开网工单系统真机验证脚本（独立运行，不经过 Agent）

在能访问开网工单系统的机器上运行。默认**只预览不改动**：
登录 → 搜索待处理工单 → 逐单打印「源/目的 IP + 合肥判定 + 将执行动作」。

用法：
    # 仅预览（安全，不改任何工单）
    python test_ops_order.py https://firewall.example.com <用户名> <密码> --cidr 10.1.0.0/24,10.0.0.0/8

    # 真正执行某张工单（受理/提交，会改动系统！）
    python test_ops_order.py https://firewall.example.com <用户名> <密码> --cidr ... --exec NASP-ACL-20260101-001-HF

借此核对：pending_status 是否要改、process_group 取值、生产例行变更/立即执行是否与系统一致、合肥命中是否符合预期。
"""
import sys, json, argparse
from app.core.config import OpsOrderConfig
from app.tools.ops_ticket_tools import OpsTicketClient


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("base_url")
    ap.add_argument("username")
    ap.add_argument("password")
    ap.add_argument("--cidr", default="", help="合肥网段，逗号分隔")
    ap.add_argument("--limit", type=int, default=20)
    ap.add_argument("--exec", dest="exec_order", default="", help="真正执行的工单号（危险）")
    ap.add_argument("--pending", default="待处理", help="待处理状态匹配子串")
    args = ap.parse_args()

    cidrs = [c.strip() for c in args.cidr.split(",") if c.strip()]
    cfg = OpsOrderConfig(base_url=args.base_url, username=args.username, password=args.password,
                         verify_ssl=False, hefei_cidrs=cidrs, pending_status=args.pending, enabled=True)
    client = OpsTicketClient(cfg)

    print("① 登录 ...")
    client.login()
    print(f"   ✓ 取得 token={client.token[:18]}...\n")

    print(f"② 搜索待处理工单（匹配词「{args.pending}」，合肥网段 {cidrs or '未配置'}）...")
    orders = client.search_pending(args.limit)
    if not orders:
        print("   未找到待处理工单。若确有工单，调整 --pending 匹配词后重试（真机状态名可能不同）。")
    for o in orders:
        tag = "【合肥】" if o["hefei_match"] else "【非合肥】"
        print(f"   {tag} {o['order_no']}  状态={o['status']}")
        print(f"        源IP={o['source_ip']}  目的IP={o['dest_ip']}")
        if o["hefei_match"]:
            print(f"        命中地址={o['matched_address']}")
        print(f"        将执行: {o['planned_action']}")

    if args.exec_order:
        print(f"\n③ ⚠ 真正执行工单 {args.exec_order}（会改动系统）...")
        result = client.execute(args.exec_order)
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print("\n（预览模式，未改动任何工单。加 --exec <工单号> 才会真正受理/提交。）")


if __name__ == "__main__":
    main()
