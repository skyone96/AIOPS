"""
SQLite 本地数据库管理模块 - 存储值班排班 (eccworker) 等数据
"""
from __future__ import annotations
import os
import sys
import sqlite3
import logging

logger = logging.getLogger(__name__)


def get_data_dir() -> str:
    """获取可写数据目录（db / 本地配置 / cookie 等运行时文件统一放这里）。

    - 打包环境(PyInstaller/Electron)：安装目录(如 /opt)属主为 root、普通用户只读，
      故放用户家目录 ~/.aiops，保证有写权限（否则 db/配置落盘会静默失败）。
    - 开发环境：沿用 backend 目录，不改变现有开发数据位置。
    可用环境变量 AIOPS_DATA_DIR 覆盖。
    """
    env = os.environ.get("AIOPS_DATA_DIR")
    if env:
        base_dir = env
    elif getattr(sys, "frozen", False):
        base_dir = os.path.join(os.path.expanduser("~"), ".aiops")
    else:
        # app/core/database.py 上溯三级 = backend 目录
        base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    try:
        os.makedirs(base_dir, exist_ok=True)
    except Exception:
        pass
    return base_dir


def get_db_path() -> str:
    """获取 SQLite 数据库文件路径（位于用户可写数据目录）"""
    return os.path.normpath(os.path.join(get_data_dir(), "aiops.db"))


def init_db():
    """初始化数据库与表结构"""
    db_path = get_db_path()
    logger.info(f"Initializing SQLite database at: {db_path}")
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()
    try:
        # 创建值班表
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS eccworker (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            eccworker TEXT NOT NULL,
            workdate TEXT NOT NULL
        );
        """)
        # 创建日期索引
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_eccworker_workdate ON eccworker (workdate);")
        conn.commit()
        logger.info("SQLite database and eccworker table initialized successfully.")
    except Exception as e:
        logger.error(f"Failed to initialize SQLite table: {e}", exc_info=True)
    finally:
        conn.close()


def get_db_connection() -> sqlite3.Connection:
    """获取 SQLite 数据库连接"""
    db_path = get_db_path()
    return sqlite3.connect(db_path)
