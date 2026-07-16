"""操作本地 WPS 生成并格式化表格工具"""
from __future__ import annotations
import os
import json
import logging
try:
    import winreg
except ImportError:
    winreg = None

try:
    import pythoncom
    import win32com.client
except ImportError:
    pythoncom = None
    win32com = None
from typing import List, Any, Union, Optional
from langchain_core.tools import tool

logger = logging.getLogger(__name__)


def get_desktop_path() -> str:
    """获取 Windows 系统的真实桌面路径，支持 OneDrive 或自定义路径重定向"""
    if not winreg:
        # Fallback for non-Windows (Linux / macOS)
        return os.path.join(os.path.expanduser("~"), "Desktop")
    try:
        key = winreg.OpenKey(
            winreg.HKEY_CURRENT_USER,
            r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders"
        )
        path, _ = winreg.QueryValueEx(key, "Desktop")
        winreg.CloseKey(key)
        return os.path.expandvars(path)
    except Exception as e:
        logger.warning(f"Failed to read desktop path from registry: {e}")
        return os.path.join(os.path.expanduser("~"), "Desktop")


def find_wps_et_via_registry() -> Optional[str]:
    """通过 Windows 注册表查找 WPS 的 et.exe 或 wps.exe 路径"""
    if not winreg:
        return None
    hkeys = [winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE]
    sub_keys = [
        r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\et.exe",
        r"SOFTWARE\Wow6432Node\Microsoft\Windows\CurrentVersion\App Paths\et.exe",
        r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\wps.exe",
        r"SOFTWARE\Wow6432Node\Microsoft\Windows\CurrentVersion\App Paths\wps.exe"
    ]
    for hkey in hkeys:
        for sub_key in sub_keys:
            try:
                with winreg.OpenKey(hkey, sub_key) as key:
                    path, _ = winreg.QueryValueEx(key, "")
                    if path:
                        if path.lower().endswith("wps.exe"):
                            et_candidate = os.path.normpath(os.path.join(os.path.dirname(path), "et.exe"))
                            if os.path.exists(et_candidate):
                                return et_candidate
                        if os.path.exists(path):
                            return os.path.normpath(path)
            except Exception:
                pass
    return None


def create_table_via_com(
    file_path: str,
    title: str,
    headers: List[str],
    data_rows: List[List[Any]],
    sheet_name: str
) -> bool:
    """通道一：使用 WPS COM (win32com) 自动化接口创建并前台展示表格"""
    if not pythoncom or not win32com:
        logger.warning("COM interfaces are not available on this platform.")
        return False
    pythoncom.CoInitialize()
    et = None
    wb = None
    try:
        # WPS 表格的注册表 COM 名称为 Ket.Application，若失败则回退至 Excel.Application
        try:
            et = win32com.client.Dispatch("Ket.Application")
        except Exception:
            logger.info("Ket.Application dispatch failed, trying Excel.Application")
            et = win32com.client.Dispatch("Excel.Application")
            
        # 设置可见并允许用户控制，防止 Python 进程退出后 WPS 关闭
        et.Visible = True
        et.UserControl = True
        
        # 新增工作簿
        wb = et.Workbooks.Add()
        sheet = wb.ActiveSheet
        # 限制工作表名最大 31 字符，且去除非法字符
        safe_sheet_name = "".join(c for c in sheet_name if c not in r"\/?*[]")[:31]
        if safe_sheet_name:
            sheet.Name = safe_sheet_name
            
        current_row = 1
        num_cols = max(len(headers), 1)
        
        # 1. 绘制大标题 (合并 A1 到最后一列)
        if title:
            sheet.Range(sheet.Cells(1, 1), sheet.Cells(1, num_cols)).Merge()
            title_cell = sheet.Cells(1, 1)
            title_cell.Value = title
            title_cell.Font.Size = 16
            title_cell.Font.Bold = True
            title_cell.HorizontalAlignment = -4108  # xlCenter
            sheet.Rows(1).RowHeight = 40
            current_row += 1
            
        # 2. 写入表头并美化
        header_row_idx = current_row
        for col_idx, h in enumerate(headers, 1):
            cell = sheet.Cells(header_row_idx, col_idx)
            cell.Value = str(h)
            cell.Font.Bold = True
            cell.Font.Size = 11
            # 背景色：莫兰迪天蓝色 (BGR: B=238, G=215, R=189 -> 十六进制 0xEED7BD)
            cell.Interior.Color = 0xEED7BD
            cell.HorizontalAlignment = -4108  # xlCenter
            
        sheet.Rows(header_row_idx).RowHeight = 25
        current_row += 1
        
        # 3. 填充数据行
        for r_idx, r_data in enumerate(data_rows):
            for col_idx, val in enumerate(r_data, 1):
                if col_idx > len(headers):
                    break
                cell = sheet.Cells(current_row, col_idx)
                cell.Value = val
            sheet.Rows(current_row).RowHeight = 20
            current_row += 1
            
        # 4. 为表格添加纤细网格边框
        # 范围包括表头及数据行
        table_range = sheet.Range(sheet.Cells(header_row_idx, 1), sheet.Cells(current_row - 1, num_cols))
        # xlEdgeLeft = 7, xlEdgeTop = 8, xlEdgeBottom = 9, xlEdgeRight = 10, xlInsideVertical = 11, xlInsideHorizontal = 12
        for border_id in [7, 8, 9, 10, 11, 12]:
            try:
                border = table_range.Borders(border_id)
                border.LineStyle = 1  # xlContinuous
                border.Weight = 2     # xlThin
                border.ColorIndex = -4105 # xlColorIndexAutomatic
            except Exception as e:
                logger.debug(f"Failed to set border {border_id}: {e}")
                
        # 5. 自动调整列宽
        sheet.Columns.AutoFit()
        
        # 6. 保存工作簿 (若已存在则直接覆盖)
        if os.path.exists(file_path):
            try:
                os.remove(file_path)
            except Exception:
                pass
        wb.SaveAs(file_path)
        return True
    except Exception as e:
        logger.error(f"COM dispatch execution failed: {e}", exc_info=True)
        return False
    finally:
        pythoncom.CoUninitialize()


def create_table_via_openpyxl(
    file_path: str,
    title: str,
    headers: List[str],
    data_rows: List[List[Any]],
    sheet_name: str
) -> bool:
    """通道二：当 COM 接口失败时，使用 openpyxl 库在后台生成表格并启动 WPS 关联进程"""
    import openpyxl
    from openpyxl.styles import Font, Alignment, PatternFill, Border, Side
    from openpyxl.utils import get_column_letter
    import subprocess
    
    # 限制工作表名最大 31 字符，且去除非法字符
    safe_sheet_name = "".join(c for c in sheet_name if c not in r"\/?*[]")[:31]
    
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = safe_sheet_name if safe_sheet_name else "Sheet1"
    
    thin_side = Side(style='thin', color='CCCCCC')
    thin_border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)
    
    current_row = 1
    num_cols = max(len(headers), 1)
    
    # 1. 写入大标题
    if title:
        ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=num_cols)
        title_cell = ws.cell(row=1, column=1, value=title)
        title_cell.font = Font(name='Segoe UI', size=16, bold=True)
        title_cell.alignment = Alignment(horizontal='center', vertical='center')
        ws.row_dimensions[1].height = 40
        current_row += 1
        
    # 2. 写入表头
    header_row_idx = current_row
    header_font = Font(name='Segoe UI', size=11, bold=True)
    header_fill = PatternFill(start_color='BDD7EE', end_color='BDD7EE', fill_type='solid') # 莫兰迪蓝色背景
    header_align = Alignment(horizontal='center', vertical='center')
    
    for col_idx, h in enumerate(headers, 1):
        cell = ws.cell(row=header_row_idx, column=col_idx, value=str(h))
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = header_align
        cell.border = thin_border
        
    ws.row_dimensions[header_row_idx].height = 25
    current_row += 1
    
    # 3. 写入数据行
    for r_data in data_rows:
        for col_idx, val in enumerate(r_data, 1):
            if col_idx > len(headers):
                break
            cell = ws.cell(row=current_row, column=col_idx, value=val)
            cell.font = Font(name='Segoe UI', size=10)
            cell.border = thin_border
        ws.row_dimensions[current_row].height = 20
        current_row += 1
        
    # 4. 自动计算合适列宽并设置
    for col in ws.columns:
        max_len = 0
        col_letter = get_column_letter(col[0].column)
        for cell in col:
            val_str = str(cell.value or '')
            # 使用 gbk 编码测算英文字符与中文字符所占字节宽度
            val_len = len(val_str.encode('gbk', errors='ignore'))
            if val_len > max_len:
                max_len = val_len
        ws.column_dimensions[col_letter].width = max(max_len + 3, 10)
        
    # 保存文件
    wb.save(file_path)
    
    # 5. 尝试在系统前台打开 WPS 关联程序
    try:
        if hasattr(os, 'startfile'):
            os.startfile(file_path)
            return True
        else:
            # On Linux/macOS, try to use xdg-open or open command
            import subprocess
            import platform
            system = platform.system()
            if system == "Darwin":
                subprocess.Popen(["open", file_path])
            else:
                subprocess.Popen(["xdg-open", file_path])
            return True
    except Exception as start_err:
        logger.warning(f"Default file open failed: {start_err}. Trying manual search for et.exe.")
        
        # 优先使用注册表查找 et.exe 安装路径
        et_path = find_wps_et_via_registry()
        
        if not et_path:
            # 备选：遍历搜索本地 WPS et.exe 安装路径
            local_appdata = os.environ.get("LOCALAPPDATA", "")
            program_files = os.environ.get("ProgramFiles", "C:\\Program Files")
            program_files_x86 = os.environ.get("ProgramFiles(x86)", "C:\\Program Files (x86)")
            
            search_dirs = [
                os.path.join(local_appdata, "Kingsoft"),
                os.path.join(program_files, "Kingsoft"),
                os.path.join(program_files_x86, "Kingsoft")
            ]
            
            for s_dir in search_dirs:
                if not os.path.exists(s_dir):
                    continue
                for root, _, files in os.walk(s_dir):
                    if "et.exe" in files:
                        et_path = os.path.join(root, "et.exe")
                        break
                if et_path:
                    break
                
        if et_path:
            try:
                subprocess.Popen([et_path, file_path])
                return True
            except Exception as popen_err:
                logger.error(f"Failed to start et.exe manually: {popen_err}")
        else:
            try:
                subprocess.Popen(["et", file_path], shell=True)
                return True
            except Exception as cmd_err:
                logger.error(f"Failed to launch 'et' command: {cmd_err}")
                
    return False


@tool
async def generate_wps_excel(
    data: Union[List[List[Any]], str],
    headers: List[str],
    title: str = "AIOps 运维数据导出",
    sheet_name: str = "Sheet1",
    file_name: str = "aiops_export.xlsx"
) -> str:
    """
    操作本地计算机的 WPS Office (Spreadsheets) 生成格式化的表格并前台展示。

    Args:
        data: 二维数组，表示表格的行数据。例如：[["2026-05-20", "host-01", "CPU 高"], ["2026-05-20", "host-02", "内存高"]]。也可以传入 JSON 序列化后的二维数组字符串。
        headers: 表头列表（字符串数组）。例如：["时间", "主机名", "详情"]。
        title: 表格大标题（默认为 "AIOps 运维数据导出"）。若提供，会在第一行合并单元格高亮显示。
        sheet_name: 工作表（Sheet）名称，默认 "Sheet1"。
        file_name: 导出的 Excel 文件名称（以 .xlsx 结尾），默认 "aiops_export.xlsx"。

    Returns:
        操作的成功状态及保存的文件路径。
    """
    # 规范化输入格式
    if isinstance(data, str):
        try:
            parsed_data = json.loads(data)
            if not isinstance(parsed_data, list):
                return "错误：输入的 data 解析后不是有效的二维数组格式。"
            data_rows = parsed_data
        except Exception as parse_err:
            return f"错误：解析 data 参数为 JSON 失败，请检查格式。详情：{parse_err}"
    else:
        data_rows = data

    if not isinstance(data_rows, list) or any(not isinstance(r, list) for r in data_rows):
        return "错误：data 参数必须是二维数组/列表嵌套列表的形式。"

    if not headers or not isinstance(headers, list):
        return "错误：headers 参数不可为空，且必须是列表类型。"

    # 解析文件路径，统一保存在 Windows 桌面
    desktop_dir = get_desktop_path()
    if not file_name.lower().endswith(".xlsx"):
        file_name += ".xlsx"
    file_path = os.path.normpath(os.path.join(desktop_dir, file_name))

    import anyio.to_thread

    # 双通道执行
    logger.info(f"Attempting to generate table via COM. Path: {file_path}")
    com_success = await anyio.to_thread.run_sync(
        create_table_via_com,
        file_path,
        title,
        headers,
        data_rows,
        sheet_name
    )

    if com_success:
        return f"成功：已成功启动本地 WPS 表格并创建表格。\n保存文件路径：{file_path}\n操作方式：WPS COM 自动化控制"

    logger.info(f"COM method failed or returned False. Falling back to openpyxl for: {file_path}")
    openpyxl_success = await anyio.to_thread.run_sync(
        create_table_via_openpyxl,
        file_path,
        title,
        headers,
        data_rows,
        sheet_name
    )

    if openpyxl_success:
        return f"成功：已成功生成表格文件并调起 WPS 打开。\n保存文件路径：{file_path}\n操作方式：openpyxl 后台生成 + 进程关联启动"

    return f"部分成功：已在本地桌面生成表格文件，但无法自动打开 WPS Office 程序。您可以手动在桌面打开此文件。\n保存文件路径：{file_path}"
