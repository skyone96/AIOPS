"""值班排班查询工具集 —— 让 Agent 能回答"谁值班"

数据来自本地 SQLite eccworker 表（由 ops_panel_api 从远端排班 API 同步）。
"""
from __future__ import annotations
import json
from datetime import date, timedelta
from typing import Dict, List
from langchain_core.tools import tool
from ..core.database import get_db_connection


def _query_workers(dates: List[str]) -> Dict[str, List[str]]:
    """查询给定日期列表的值班人员，返回 {date: [workers]}。"""
    if not dates:
        return {}
    conn = get_db_connection()
    cur = conn.cursor()
    try:
        placeholders = ",".join("?" * len(dates))
        cur.execute(
            f"SELECT workdate, eccworker FROM eccworker WHERE workdate IN ({placeholders}) ORDER BY workdate",
            dates,
        )
        rows = cur.fetchall()
    finally:
        conn.close()
    out: Dict[str, List[str]] = {d: [] for d in dates}
    for workdate, worker in rows:
        out.setdefault(workdate, []).append(worker)
    return out


def _resolve_dates(query_date: str) -> List[str]:
    today = date.today()
    q = (query_date or "today").strip().lower()
    if q in ("today", "今天", ""):
        return [today.isoformat()]
    if q in ("tomorrow", "明天"):
        return [(today + timedelta(days=1)).isoformat()]
    if q in ("yesterday", "昨天"):
        return [(today - timedelta(days=1)).isoformat()]
    if q in ("week", "本周", "未来一周", "7days"):
        return [(today + timedelta(days=i)).isoformat() for i in range(7)]
    # 具体日期 YYYY-MM-DD
    return [query_date.strip()[:10]]


@tool
def get_duty_roster(query_date: str = "today") -> str:
    """查询 724/ECC 值班人员名单。
    Args:
        query_date: today（今天，默认）、tomorrow（明天）、yesterday（昨天）、
                    week（未来一周），或具体日期 'YYYY-MM-DD'
    Returns:
        值班名单 JSON：{date: [值班人...]}。若本地无数据，提示先在值班日历点击同步。
    """
    try:
        dates = _resolve_dates(query_date)
        roster = _query_workers(dates)
        has_any = any(roster.values())
        result = {
            "query": query_date,
            "roster": roster,
            "today": date.today().isoformat(),
        }
        if not has_any:
            result["hint"] = "本地暂无该日期值班数据，请在右侧值班日历点击「同步排班」，或调用 /api/ops/load-eccworker 拉取。"
        return json.dumps(result, ensure_ascii=False)
    except Exception as e:
        return f"[ERROR] 查询值班名单失败: {e}"


DUTY_QUERY_TOOLS = [get_duty_roster]
