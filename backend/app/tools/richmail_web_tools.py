"""RichMail (彩讯) SE 网页邮箱 requests 模拟登录工具集

适用：RichMail SE 版网页邮箱，IMAP/SMTP 被关闭、只剩 webmail 时的兜底方案。
协议依据真实抓包（彩讯 SE webmail）整理：

  登录: POST {base}/webmail/login/loginapi.do?cguid=<n>   (form, 密码 MD5)
        → 302, sid 在 Location 与 Set-Cookie 中
  会话: cookie(sid/JSESSIONID/RMKEY) + URL 参数 sid
  列表: POST {base}/RmWeb/mail?func=mbox:listMessages&sid=<sid>  (XML body)
  读信: POST {base}/RmWeb/mail?func=mbox:readMessage&sid=<sid>   (XML body)
  响应: {'code':'S_OK','var':...}，多为 GBK 编码

配置（EmailConfig）::
  protocol     = "richmail_web"
  webmail_url  = "https://mail.example.com"             # 不含 /webmail
  username     = "user@example.com"                     # 完整邮箱
  password     = "明文登录密码"                          # 代码内部自动 MD5
  webmail_verify_ssl = False                            # 内网自签证书
  webmail_extra(可选 JSON) = {
      "inbox_fid": 1,            # 收件箱文件夹 id，默认 1
      "response_encoding": "gbk" # 强制响应编码；默认自动(utf-8→gbk 回退)
  }
"""
from __future__ import annotations
import os, re, json, time, random, hashlib
import http.cookiejar
from urllib.parse import urlsplit, parse_qs
from typing import Any, Dict, List, Optional
import requests
import urllib3
from langchain_core.tools import tool
from langchain_core.runnables import RunnableConfig
from ..core.config import get_config, EmailConfig

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

# cookie 等会话文件放用户可写数据目录（打包后安装目录只读）
from ..core.database import get_data_dir as _get_data_dir
_PROFILE_DIR = os.path.join(_get_data_dir(), ".richmail")
os.makedirs(_PROFILE_DIR, exist_ok=True)


def _err(msg: str) -> str:
    """统一错误前缀，配合 base_agent.is_error_output() 识别。"""
    return f"[ERROR] RichMail webmail: {msg}"


def _cguid() -> str:
    return str(random.randint(1000000000000, 9999999999999))


def _decode(resp: requests.Response, forced: Optional[str] = None) -> str:
    """按字节解码响应：优先 forced/声明编码，UTF-8 失败时回退 GBK。"""
    raw = resp.content
    if forced:
        return raw.decode(forced, errors="replace")
    for enc in ("utf-8", "gbk"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


def _extract_var(text: str):
    """从 {'code':'S_OK','var':<payload>} 中取出 var 负载。
    list 的 var 是合法 JSON 数组；read 的 var 是 JS 对象(含无引号 key)，返回原始片段。"""
    if "'S_OK'" not in text and '"S_OK"' not in text:
        m = re.search(r"'code'\s*:\s*'([^']+)'", text)
        raise ValueError(f"接口返回非成功状态: {m.group(1) if m else text[:150]}")
    i = text.find("'var'")
    if i < 0:
        raise ValueError("响应中未找到 var 字段")
    j = text.find(":", i) + 1
    while text[j] in " \r\n\t":
        j += 1
    if text[j] == "[":  # 数组：括号配对后 json.loads
        depth = 0
        for k in range(j, len(text)):
            if text[k] == "[":
                depth += 1
            elif text[k] == "]":
                depth -= 1
                if depth == 0:
                    return json.loads(text[j:k + 1])
        raise ValueError("数组未闭合")
    return text[j:]  # 对象：交给调用方正则解析


def _re1(pattern: str, text: str, default: str = "") -> str:
    m = re.search(pattern, text, re.S)
    return m.group(1) if m else default


def _unescape_js(s: str) -> str:
    """还原 JS 字符串转义(\\r \\n \\t \\" \\/ \\uXXXX)。"""
    if not s:
        return s
    try:
        return json.loads('"' + s + '"')  # 已是合法 JSON 字符串体，直接解析
    except Exception:
        return (s.replace('\\r', '\r').replace('\\n', '\n').replace('\\t', '\t')
                 .replace('\\"', '"').replace('\\/', '/').replace('\\\\', '\\'))


class RichMailClient:
    def __init__(self, cfg: EmailConfig):
        if not cfg.webmail_url:
            raise ValueError("未配置 webmail_url")
        if "@" not in (cfg.username or ""):
            raise ValueError("username 需为完整邮箱地址，如 user@domain")
        self.cfg = cfg
        self.base = cfg.webmail_url.rstrip("/")
        self.extra: Dict[str, Any] = json.loads(cfg.webmail_extra) if cfg.webmail_extra else {}
        self.enc = self.extra.get("response_encoding")
        self.userid, self.domain = cfg.username.split("@", 1)
        self.sid: Optional[str] = None
        self.s = requests.Session()
        self.s.verify = cfg.webmail_verify_ssl
        self.s.headers.update({"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AIOPS-RichMail/1.0"})
        safe = re.sub(r"[^a-zA-Z0-9]", "_", cfg.username)
        self.jar = http.cookiejar.LWPCookieJar(os.path.join(_PROFILE_DIR, f"cookies_{safe}.txt"))
        if os.path.exists(self.jar.filename):
            try:
                self.jar.load(ignore_discard=True, ignore_expires=True)
            except Exception:
                pass
        self.s.cookies = self.jar
        # 复用磁盘 cookie 里的 sid
        for c in self.jar:
            if c.name == "sid" and c.value:
                self.sid = c.value

    def _save(self):
        try:
            self.jar.save(ignore_discard=True, ignore_expires=True)
        except Exception:
            pass

    # ── 登录 ──────────────────────────────────────────────────────────────
    def login(self) -> None:
        md5pwd = hashlib.md5((self.cfg.password or "").encode()).hexdigest()
        login_url = f"{self.base}/webmail/login/login.do"
        form = {
            "usernumber": self.cfg.username, "password": md5pwd,
            "checkCode": "", "loginModel": "", "validateCode": "",
            "returnurl": login_url, "loginType": "WEB", "version": "version",
            "userid": self.userid, "mailType": "0", "passwordType": "0",
            "domain": self.domain, "model": "", "locale": "zh_CN",
        }
        form.update(self.extra.get("login_extra_params", {}))
        r = self.s.post(f"{self.base}/webmail/login/loginapi.do?cguid={_cguid()}",
                        data=form, timeout=20, allow_redirects=False)
        # sid 在 302 Location 或 Set-Cookie 中
        loc = r.headers.get("Location", "")
        sid = parse_qs(urlsplit(loc).query).get("sid", [None])[0]
        if not sid:
            for c in self.jar:
                if c.name == "sid":
                    sid = c.value
        if not sid:
            body = _decode(r, self.enc)
            raise ValueError(f"登录失败(未取得 sid)。HTTP {r.status_code}，提示：{_re1(r'(验证码|密码错误|错误|失败|locked|invalid)[^<\"]{0,30}', body) or body[:150]}")
        self.sid = sid
        if loc:  # 跟进 m.do 完成会话初始化
            try:
                self.s.get(loc, timeout=15)
            except Exception:
                pass
        self._save()

    def _api(self, func: str, xml_body: str) -> str:
        if not self.sid:
            self.login()
        url = f"{self.base}/RmWeb/mail?func={func}&sid={self.sid}"
        r = self.s.post(url, data=xml_body.encode("utf-8"), timeout=25,
                        headers={"Content-Type": "application/xml; charset=UTF-8"})
        text = _decode(r, self.enc)
        # sid 失效特征：返回登录页/会话过期 → 重登一次重试
        if r.status_code in (302, 401) or "S_NOLOGIN" in text or "loginapi" in text:
            self.login()
            url = f"{self.base}/RmWeb/mail?func={func}&sid={self.sid}"
            r = self.s.post(url, data=xml_body.encode("utf-8"), timeout=25,
                            headers={"Content-Type": "application/xml; charset=UTF-8"})
            text = _decode(r, self.enc)
        self._save()
        return text

    # ── 列表 / 读信 / 管理 ─────────────────────────────────────────────────
    def list_inbox(self, limit: int = 20, unread_only: bool = False) -> List[Dict]:
        fid = int(self.extra.get("inbox_fid", 1))
        body = (f'<object><int name="start">1</int>'
                f'<string name="order">receiveDate</string><int name="desc">1</int>'
                f'<int name="fid">{fid}</int><int name="norefreshSid">0</int>'
                f'<int name="total">{max(1, limit)}</int>'
                f'<string name="sessionEnable">0</string></object>')
        arr = _extract_var(self._api("mbox:listMessages", body))
        out = []
        for it in arr:
            flags = it.get("flags", {}) or {}
            if unread_only and flags.get("read", 0):
                continue
            out.append({
                "id": it.get("mid", ""),
                "from": it.get("from", ""),
                "to": it.get("to", ""),
                "subject": it.get("subject", ""),
                "summary": it.get("summary", ""),
                "received_at": it.get("receiveDate", 0),
                "is_read": bool(flags.get("read", 0)),
                "has_attachment": bool(flags.get("attached", 0)),
                "attachment_num": it.get("attachmentNum", 0),
            })
        return out

    def read_mail(self, mail_id: str, mark_read: bool = True) -> Dict:
        body = (f'<object><string name="mode">both</string>'
                f'<int name="filterStylesheets">0</int><int name="filterImages">0</int>'
                f'<int name="filterLinks">0</int><int name="supportTNEF">0</int>'
                f'<int name="fileterScripts">1</int><int name="filterFrames">1</int>'
                f'<int name="markRead">{1 if mark_read else 0}</int>'
                f'<string name="encoding">utf-8</string>'
                f'<string name="mid">{mail_id}</string></object>')
        text = self._api("mbox:readMessage", body)
        var = _extract_var(text)  # read 的 var 是 JS 对象(无引号 key)，返回原始片段
        S = r'"?{0}"?\s*:\s*"((?:[^"\\]|\\.)*)"'  # 匹配带或不带引号的 key
        body = _re1(S.format("content"), var)
        return {
            "mail_id": mail_id,
            "from": _re1(S.format("account"), var) or _re1(S.format("sender"), var),
            "to": _re1(S.format("to"), var),
            "subject": _re1(S.format("subject"), var),
            "date": _re1(r'"?(?:sendDate|receiveDate)"?\s*:\s*(\d+)', var),
            "content": _unescape_js(body)[:8000],
        }

    def delete_mail(self, mail_id: str) -> bool:
        """移入已删除/彻底删除。注：删除接口未在抓包中出现，按 SE 标准 func 实现，
        首次使用请人工核对结果（已有审批兜底）。"""
        body = (f'<object><array name="mids"><string>{mail_id}</string></array>'
                f'<int name="fid">{int(self.extra.get("inbox_fid", 1))}</int></object>')
        text = self._api("mbox:deleteMessages", body)
        return "S_OK" in text


_client_cache: Dict[str, RichMailClient] = {}


def _get_client() -> Optional[RichMailClient]:
    cfg = get_config()
    active = [e for e in cfg.emails if e.enabled and e.protocol == "richmail_web" and e.webmail_url]
    if not active:
        return None
    c0 = active[0]
    if c0.username not in _client_cache:
        _client_cache[c0.username] = RichMailClient(c0)
    return _client_cache[c0.username]


# ── LangChain Tools ───────────────────────────────────────────────────────────
@tool
def richmail_login() -> str:
    """登录 RichMail 网页邮箱（requests 后台模拟，密码自动 MD5）。
    通常无需手动调用——读取邮件时会自动登录。Returns: 登录状态 JSON。"""
    client = _get_client()
    if not client:
        return _err("未找到 protocol=richmail_web 且配置了 webmail_url 的邮箱账户")
    try:
        client.login()
        return json.dumps({"status": "logged_in", "user": client.cfg.username, "sid": client.sid[:12] + "..."}, ensure_ascii=False)
    except Exception as e:
        return _err(str(e))


@tool
def richmail_list_inbox(limit: int = 20, unread_only: bool = False) -> str:
    """读取 RichMail 收件箱邮件列表（含发件人/主题/摘要/已读状态）。
    Args:
        limit: 最多返回邮件数
        unread_only: 是否只看未读
    Returns: 邮件列表 JSON。"""
    client = _get_client()
    if not client:
        return _err("未配置 richmail_web 账户")
    try:
        mails = client.list_inbox(limit, unread_only)
        return json.dumps({"emails": mails, "count": len(mails), "source": "richmail_web"}, ensure_ascii=False)
    except Exception as e:
        return _err(str(e))


@tool
def richmail_read_mail(mail_id: str, mark_read: bool = True) -> str:
    """读取 RichMail 单封邮件完整内容（发件人/主题/正文）。
    Args:
        mail_id: 邮件ID（来自 richmail_list_inbox 的 id 字段）
        mark_read: 读取后是否标记为已读
    Returns: 邮件内容 JSON。"""
    client = _get_client()
    if not client:
        return _err("未配置 richmail_web 账户")
    try:
        return json.dumps(client.read_mail(mail_id, mark_read), ensure_ascii=False)
    except Exception as e:
        return _err(str(e))


@tool
async def richmail_delete_mail(mail_id: str, config: Optional[RunnableConfig] = None) -> str:
    """删除 RichMail 邮件（高危操作，需人工审批后执行）。
    Args:
        mail_id: 要删除的邮件ID
    Returns: 删除状态。"""
    from ..agents.base_agent import check_and_request_approval
    approved = await check_and_request_approval("richmail_delete_mail", {"mail_id": mail_id}, config)
    if not approved:
        return "[ERROR] 用户拒绝了删除邮件的操作"
    client = _get_client()
    if not client:
        return _err("未配置 richmail_web 账户")
    try:
        import anyio.to_thread
        ok = await anyio.to_thread.run_sync(client.delete_mail, mail_id)
        return json.dumps({"status": "deleted" if ok else "failed", "mail_id": mail_id}, ensure_ascii=False)
    except Exception as e:
        return _err(str(e))


# 注：richmail_delete_mail 删除接口未经真机验证，暂不注册暴露给 Agent；
# 需启用时把它加回下面列表即可（已带人工审批兜底）。
RICHMAIL_WEB_TOOLS = [richmail_login, richmail_list_inbox, richmail_read_mail]
