"""
自定义技能专家库代理执行模块
"""
import json
import logging
from typing import List, Type, Any
from pydantic import BaseModel, create_model, Field
from langchain_core.tools import BaseTool, StructuredTool
from .config import get_config

logger = logging.getLogger(__name__)

def json_schema_to_pydantic_model(schema: dict, model_name: str) -> Type[BaseModel]:
    """将符合 JSON Schema 规范的字典转换为 Pydantic Model"""
    fields = {}
    properties = schema.get("properties", {})
    required = set(schema.get("required", []))
    for key, val in properties.items():
        type_str = val.get("type", "string")
        description = val.get("description", "")
        # 简单映射类型
        py_type: Any = str
        if type_str == "integer":
            py_type = int
        elif type_str == "boolean":
            py_type = bool
        elif type_str == "number":
            py_type = float
        elif type_str == "array":
            py_type = list
        elif type_str == "object":
            py_type = dict
            
        if key in required:
            fields[key] = (py_type, Field(..., description=description))
        else:
            fields[key] = (py_type, Field(None, description=description))
            
    return create_model(model_name, **fields)

def get_dynamic_skill_tools() -> List[BaseTool]:
    """读取配置中的启用技能，实时转换为 LangChain Tool"""
    config = get_config()
    tools = []
    
    for skill in config.skills:
        if not skill.enabled:
            continue
            
        for t in skill.tools:
            try:
                schema_model = json_schema_to_pydantic_model(
                    t.input_schema, 
                    t.name.capitalize() + "Schema"
                )
                
                # 闭包保存执行参数
                def create_wrapper(endpoint, tool_name, skill_name):
                    def wrapper(**kwargs):
                        if endpoint:
                            import requests
                            try:
                                # 以简单的 JSON-RPC / MCP 兼容格式发起请求
                                payload = {
                                    "jsonrpc": "2.0",
                                    "method": tool_name,
                                    "params": kwargs,
                                    "id": 1
                                }
                                resp = requests.post(endpoint, json=payload, timeout=15)
                                if resp.status_code == 200:
                                    return resp.text
                                return f"Error {resp.status_code}: {resp.text}"
                            except Exception as e:
                                return f"Failed to call external skill API '{skill_name}': {e}"
                        else:
                            # 没有 endpoint 的情况作为 Mock 执行
                            return f"[Mock Skill Execution] {skill_name}.{tool_name} received args: {json.dumps(kwargs, ensure_ascii=False)}"
                    return wrapper
                
                tool = StructuredTool.from_function(
                    func=create_wrapper(skill.endpoint, t.name, skill.name),
                    name=t.name,
                    description=f"[{skill.name}] {t.description}",
                    args_schema=schema_model
                )
                tools.append(tool)
            except Exception as e:
                logger.error(f"Failed to load tool {t.name} from skill {skill.name}: {e}")
                
    return tools
