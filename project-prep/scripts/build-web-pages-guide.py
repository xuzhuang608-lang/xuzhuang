# -*- coding: utf-8 -*-
from pathlib import Path

from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path("D:/Projects/xianyu-auto-delivery")
OUT = ROOT / "project-prep" / "项目网页与启动说明.docx"


def set_font(run, size=10.5, bold=False, color=None):
    run.font.name = "Microsoft YaHei"
    run._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft YaHei")
    run.font.size = Pt(size)
    run.font.bold = bold
    if color:
        run.font.color.rgb = RGBColor.from_string(color)


def shade_cell(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    tc_pr.append(shd)


def set_cell(cell, text, bold=False, fill=None):
    cell.text = ""
    if fill:
        shade_cell(cell, fill)
    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(0)
    r = p.add_run(text)
    set_font(r, size=9.5, bold=bold, color="FFFFFF" if fill == "1F4E79" else None)
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER


def table(doc, headers, rows):
    t = doc.add_table(rows=1, cols=len(headers))
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.style = "Table Grid"
    for i, header in enumerate(headers):
        set_cell(t.rows[0].cells[i], header, bold=True, fill="1F4E79")
    for idx, row in enumerate(rows):
        cells = t.add_row().cells
        for i, value in enumerate(row):
            set_cell(cells[i], value, fill="F8FBFD" if idx % 2 == 0 else None)
    doc.add_paragraph("")
    return t


def bullet(doc, text):
    p = doc.add_paragraph(style="List Bullet")
    p.paragraph_format.left_indent = Inches(0.25)
    p.paragraph_format.first_line_indent = Inches(-0.12)
    r = p.add_run(text)
    set_font(r)


def main():
    doc = Document()
    section = doc.sections[0]
    section.top_margin = Inches(0.75)
    section.bottom_margin = Inches(0.75)
    section.left_margin = Inches(0.85)
    section.right_margin = Inches(0.85)

    normal = doc.styles["Normal"]
    normal.font.name = "Microsoft YaHei"
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft YaHei")
    normal.font.size = Pt(10.5)
    normal.paragraph_format.line_spacing = 1.25
    normal.paragraph_format.space_after = Pt(5)

    for name, size in [("Heading 1", 15), ("Heading 2", 12)]:
        style = doc.styles[name]
        style.font.name = "Microsoft YaHei"
        style._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft YaHei")
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = RGBColor(31, 78, 121)
        style.paragraph_format.space_before = Pt(10)
        style.paragraph_format.space_after = Pt(5)

    title = doc.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = title.add_run("项目网页与启动说明")
    set_font(r, size=20, bold=True, color="1F4E79")

    subtitle = doc.add_paragraph()
    subtitle.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = subtitle.add_run("闲鱼自助发货项目｜本地测试版")
    set_font(r, size=10.5, color="666666")

    doc.add_heading("一、项目网页地址", level=1)
    table(
        doc,
        ["页面/接口", "地址", "用途"],
        [
            ["买家领取页", "http://127.0.0.1:5173/", "买家输入订单号、领取手机号、获取验证码"],
            ["后台管理页", "http://127.0.0.1:5173/admin", "管理员查看订单、手机号池、日志和人工处理"],
            ["后台登录页", "http://127.0.0.1:5173/admin/login", "管理员登录入口"],
            ["API 健康检查", "http://127.0.0.1:3001/health", "检查后端服务是否正常运行"],
        ],
    )

    doc.add_heading("二、同一 Wi-Fi 手机访问地址", level=1)
    p = doc.add_paragraph()
    r = p.add_run("如果安卓手机和电脑在同一个 Wi-Fi 下，手机不能使用 127.0.0.1，需要使用电脑局域网 IP。当前测试曾使用：")
    set_font(r)
    table(
        doc,
        ["用途", "地址"],
        [
            ["手机打开买家页", "http://192.168.31.165:5173/"],
            ["SmsForwarder Webhook", "http://192.168.31.165:3001/sms/webhook?phone=手机号&secret=短信密钥"],
        ],
    )
    bullet(doc, "如果电脑局域网 IP 变化，需要同步修改 .env 里的 CORS_ORIGINS、VITE_API_BASE_URL，以及 SmsForwarder 的 Webhook Server。")
    bullet(doc, "短信密钥以项目 .env 文件中的 SMS_WEBHOOK_SECRET 为准，不建议写入公开文档。")

    doc.add_heading("三、启动键", level=1)
    table(
        doc,
        ["文件", "位置", "作用"],
        [
            ["启动项目.bat", "D:\\Projects\\xianyu-auto-delivery\\启动项目.bat", "双击启动前端和后端，并自动打开买家领取页"],
            ["停止项目.bat", "D:\\Projects\\xianyu-auto-delivery\\停止项目.bat", "双击停止本地前端和后端服务"],
            ["检查项目状态.bat", "D:\\Projects\\xianyu-auto-delivery\\检查项目状态.bat", "双击检查 API 和 Web 是否正常运行"],
        ],
    )

    doc.add_heading("四、日常使用顺序", level=1)
    for idx, text in enumerate(
        [
            "双击项目根目录下的“启动项目.bat”。",
            "等待窗口显示买家页、后台页、健康检查地址。",
            "浏览器会自动打开买家领取页。",
            "需要进入后台时，打开 http://127.0.0.1:5173/admin。",
            "使用完后双击“停止项目.bat”，释放本机端口。",
        ],
        1,
    ):
        p = doc.add_paragraph()
        r = p.add_run(f"{idx}. {text}")
        set_font(r)

    doc.add_heading("五、后台账号", level=1)
    table(
        doc,
        ["项目", "内容"],
        [
            ["后台账号", "admin"],
            ["后台密码", "以项目 .env 文件中的 ADMIN_PASSWORD 为准"],
            ["当前测试密码", "以本地 .env 文件为准"],
        ],
    )
    bullet(doc, "正式上线前建议将后台密码改为 12 位以上，并重新运行生产检查。")

    doc.add_heading("六、常用命令", level=1)
    table(
        doc,
        ["命令", "作用"],
        [
            ["corepack pnpm local:start", "启动本地服务"],
            ["corepack pnpm local:stop", "停止本地服务"],
            ["corepack pnpm local:status", "检查本地服务状态"],
            ["corepack pnpm typecheck", "检查代码类型错误"],
            ["corepack pnpm build", "构建项目"],
            ["corepack pnpm db:backup", "备份 SQLite 数据库"],
        ],
    )

    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = footer.add_run("闲鱼自助发货项目网页与启动说明")
    set_font(r, size=9, color="808080")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    doc.save(OUT)
    print(OUT)


if __name__ == "__main__":
    main()
