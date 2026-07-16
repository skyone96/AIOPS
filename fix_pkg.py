import codecs
import json

with codecs.open('frontend/package.json', 'r', encoding='utf-8', errors='ignore') as f:
    content = f.read()

# Fix the broken description line
content = content.replace('"description": "AIOps Intelligent Agent - 运维智能体桌面应?,', '"description": "AIOps Intelligent Agent - 运维智能体桌面应用",')
content = content.replace('"description": "AIOps Intelligent Agent - 运维智能体桌面应\ufffd?,', '"description": "AIOps Intelligent Agent - 运维智能体桌面应用",')

# Also fix the icon path if it's there
content = content.replace('"icon": "public/icon.png"', '"icon": "public/icon.ico"')

# Make sure it's valid JSON
try:
    json.loads(content)
    with codecs.open('frontend/package.json', 'w', encoding='utf-8') as f:
        f.write(content)
    print("Fixed package.json successfully.")
except Exception as e:
    print(f"JSON is still invalid: {e}")
