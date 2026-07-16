"""RichMail webmail 真机验证脚本（独立运行，不经过 Agent）

在能访问内网邮箱的机器上运行，验证登录/列表/读信/编码是否正常：

    python test_richmail.py https://mail.example.com user@domain 你的密码
    # 若正文/主题乱码，加第 4 个参数强制编码：
    python test_richmail.py <url> <user> <pwd> gbk

看输出里的中文主题、发件人、正文是否正常显示即可判断编码。
"""
import sys
from app.core.config import EmailConfig
from app.tools.richmail_web_tools import RichMailClient


def main():
    if len(sys.argv) < 4:
        print(__doc__)
        sys.exit(1)
    url, user, pwd = sys.argv[1], sys.argv[2], sys.argv[3]
    enc = sys.argv[4] if len(sys.argv) > 4 else None
    extra = f'{{"response_encoding":"{enc}"}}' if enc else None

    cfg = EmailConfig(protocol="richmail_web", username=user, password=pwd,
                      webmail_url=url, webmail_verify_ssl=False, webmail_extra=extra)
    client = RichMailClient(cfg)

    print("① 登录中 ...")
    client.login()
    print(f"   ✓ 登录成功，sid={client.sid[:16]}...\n")

    print("② 读取收件箱（前 5 封）...")
    mails = client.list_inbox(limit=5)
    for i, m in enumerate(mails, 1):
        flag = "未读" if not m["is_read"] else "已读"
        att = f" 📎{m['attachment_num']}" if m["has_attachment"] else ""
        print(f"   [{i}] ({flag}){att} {m['subject']}")
        print(f"       来自: {m['from']}")
    if not mails:
        print("   (收件箱为空)")
        return

    print(f"\n③ 读取第 1 封正文（mid={mails[0]['id']}）...")
    detail = client.read_mail(mails[0]["id"], mark_read=False)
    print(f"   主题: {detail['subject']}")
    print(f"   发件人: {detail['from']}")
    print(f"   正文前 300 字:\n{'-'*50}\n{detail['content'][:300]}\n{'-'*50}")
    print("\n如果以上中文都正常显示 → 编码 OK，无需配置 response_encoding。")
    print("如果是乱码 → 重跑并在末尾加 gbk 参数。")


if __name__ == "__main__":
    main()
