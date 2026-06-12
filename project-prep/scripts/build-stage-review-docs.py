from datetime import datetime
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Pt


OUT_DIR = Path(r"D:\Projects\xianyu-auto-delivery\project-prep")
FONT = "微软雅黑"


def set_run_font(run, size=11, bold=False):
    run.font.name = FONT
    run._element.rPr.rFonts.set(qn("w:eastAsia"), FONT)
    run.font.size = Pt(size)
    run.bold = bold


def setup_doc(doc):
    style = doc.styles["Normal"]
    style.font.name = FONT
    style._element.rPr.rFonts.set(qn("w:eastAsia"), FONT)
    style.font.size = Pt(11)


def add_title(doc, text):
    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = paragraph.add_run(text)
    set_run_font(run, 18, True)


def add_heading(doc, text, level=1):
    paragraph = doc.add_paragraph()
    run = paragraph.add_run(text)
    set_run_font(run, 14 if level == 1 else 12, True)


def add_para(doc, text="", bold=False):
    paragraph = doc.add_paragraph()
    run = paragraph.add_run(text)
    set_run_font(run, 11, bold)


def add_bullets(doc, items):
    for item in items:
        paragraph = doc.add_paragraph()
        paragraph.paragraph_format.left_indent = Pt(18)
        run = paragraph.add_run("• " + item)
        set_run_font(run, 11)


def add_table(doc, headers, rows):
    table = doc.add_table(rows=1, cols=len(headers))
    table.style = "Table Grid"
    for index, header in enumerate(headers):
        run = table.rows[0].cells[index].paragraphs[0].add_run(header)
        set_run_font(run, 10, True)

    for row in rows:
        cells = table.add_row().cells
        for index, value in enumerate(row):
            run = cells[index].paragraphs[0].add_run(str(value))
            set_run_font(run, 10)


def save_doc(doc, filename):
    path = OUT_DIR / filename
    doc.save(path)
    print(path)


def build_stage_1(now):
    doc = Document()
    setup_doc(doc)
    add_title(doc, "闲鱼自助发货系统 - 第1阶段复盘文档")
    add_para(doc, f"生成时间：{now}")
    add_para(doc, "复盘范围：项目基础环境、工程骨架、前后端基础联通、数据库模型与基础验收。")

    add_heading(doc, "一、阶段目标")
    add_bullets(
        doc,
        [
            "在 D 盘建立项目目录，避免桌面和 C 盘过度杂乱。",
            "完成 Node.js、pnpm、Git、SQLite、PostgreSQL 等开发环境检查。",
            "搭建前端 React + Vite + TypeScript 应用。",
            "搭建后端 Fastify + TypeScript API 服务。",
            "建立 Prisma 数据模型和 SQLite 本地数据库。",
            "实现前端与后端健康检查联通。",
            "形成可继续开发的 monorepo 工程结构。",
        ],
    )

    add_heading(doc, "二、关键讨论与决策")
    add_table(
        doc,
        ["讨论点", "结论"],
        [
            ["项目目录", r"统一放在 D:\Projects\xianyu-auto-delivery，并将准备文档放入 project-prep。"],
            ["包管理工具", "使用 pnpm；由于系统裸 pnpm 命令可能不可用，项目脚本改为 corepack pnpm。"],
            ["数据库选择", "MVP 使用 SQLite，保留 PostgreSQL 作为后续正式部署或扩容选项。"],
            ["前端技术", "使用 React + Vite + TypeScript。"],
            ["后端技术", "使用 Fastify + TypeScript。"],
            ["健康检查", "保留 /health 用于快速确认 API 是否在线。"],
        ],
    )

    add_heading(doc, "三、实际完成内容")
    add_table(
        doc,
        ["模块", "完成情况"],
        [
            ["工程结构", "完成 apps/web、apps/api、packages/shared、prisma、data、project-prep 等目录。"],
            ["前端基础页面", "完成买家入口页、后台登录页、后台概览页雏形。"],
            ["后端基础服务", "完成 Fastify API、CORS、统一错误处理、/health 健康检查。"],
            ["共享包", "完成订单号、手机号、商品规格、状态枚举等共享规则。"],
            ["Prisma schema", "建立管理员、商品规格、手机号、订单、验证码、访问日志、手机号状态日志、后台操作日志等表。"],
            ["种子数据", "完成商品规格和默认管理员初始化脚本。"],
            ["环境检查", "完成 check-env.ps1，可查看 Node、pnpm、Git、SQLite、PostgreSQL 和项目路径。"],
            ["验证命令", "形成 corepack pnpm verify 作为主要校验命令。"],
        ],
    )

    add_heading(doc, "四、验收结果")
    add_bullets(
        doc,
        [
            "前端本地地址：http://127.0.0.1:5173/",
            "后端本地地址：http://127.0.0.1:3001/",
            "健康检查地址：http://127.0.0.1:3001/health",
            "corepack pnpm verify 可通过。",
            "第1阶段形成了可持续开发的基础骨架。",
        ],
    )

    add_heading(doc, "五、阶段结论")
    add_para(doc, "第1阶段目标已完成。项目具备继续进入手机号资源池、买家取号、验证码中转和后台管理开发的基础条件。")
    save_doc(doc, "第1阶段复盘文档（项目基础骨架）.docx")


def build_stage_2(now):
    doc = Document()
    setup_doc(doc)
    add_title(doc, "闲鱼自助发货系统 - 第2阶段复盘文档")
    add_para(doc, f"生成时间：{now}")
    add_para(doc, "复盘范围：MVP 核心业务闭环，包括手机号资源池、买家领取流程、验证码中转、后台处理、鉴权、维护任务和上线检查。")

    add_heading(doc, "一、阶段目标")
    add_bullets(
        doc,
        [
            "完成手机号资源池管理。",
            "完成买家自助创建订单和领取手机号。",
            "完成验证码接收、匹配和展示。",
            "完成 5 分钟未收到验证码后的自动重试和短冷却。",
            "完成 3 次失败转人工处理。",
            "完成后台订单记录、异常处理和人工操作。",
            "完成后台登录鉴权。",
            "完成订单到期和手机号冷却自动维护。",
            "补齐上线前配置检查和使用文档。",
        ],
    )

    add_heading(doc, "二、关键业务规则")
    add_table(
        doc,
        ["规则", "实现结果"],
        [
            ["订单号校验", "买家输入 18-20 位纯数字闲鱼订单号。"],
            ["订单真实性", "MVP 暂不接闲鱼订单同步，只做格式校验和唯一占用。"],
            ["商品规格", "支持 1小时、2小时、1天。"],
            ["手机号分配", "一个手机号同一时间只绑定一个有效订单。"],
            ["验证码等待", "获取手机号后 5 分钟内等待验证码。"],
            ["超时重试", "超过 5 分钟未取码，旧手机号进入 10 分钟短冷却，可重新取号。"],
            ["重试上限", "同一订单最多 3 次自动取号失败，超过后进入人工处理。"],
            ["使用计时", "验证码成功展示后开始计算使用时长。"],
            ["正常冷却", "订单到期后手机号进入 30 分钟冷却。"],
            ["售后方式", "买家页面提示售后通过闲鱼留言处理。"],
        ],
    )

    add_heading(doc, "三、实际完成内容")
    add_table(
        doc,
        ["模块", "完成情况"],
        [
            ["手机号资源池", "支持新增手机号、重复校验、加密保存、脱敏展示、状态管理、状态日志。"],
            ["买家订单创建", "支持订单号校验、规格选择、勾选确认、创建或读取订单。"],
            ["获取手机号", "从可用手机号中分配资源，订单和手机号进入 WAITING_CODE。"],
            ["短信 webhook", "提供 /sms/webhook，支持手机号、验证码、内容、来源和密钥校验。"],
            ["获取验证码", "匹配当前订单后展示验证码，订单进入 IN_USE，并计算 useExpireAt。"],
            ["超时重试", "5 分钟无验证码释放手机号，旧手机号 SHORT_COOLDOWN，订单回到 CREATED。"],
            ["人工处理", "后台支持重试、关闭、拉黑订单。"],
            ["后台订单视图", "展示订单状态、规格、手机号、次数、使用到期、更新时间。"],
            ["后台登录鉴权", "支持 /admin/login、Bearer token、401 回登录页、退出按钮。"],
            ["自动维护", "每分钟处理到期订单、冷却手机号、过期验证码。"],
            ["上线检查", "新增 check:prod 和 production-readiness-checklist.md。"],
            ["README", "已更新当前项目状态、启动命令、业务流程和 webhook 示例。"],
        ],
    )

    add_heading(doc, "四、主要接口")
    add_table(
        doc,
        ["接口", "用途"],
        [
            ["GET /health", "后端健康检查。"],
            ["POST /pickup/orders", "买家创建或读取自助领取订单。"],
            ["POST /pickup/orders/:id/phone", "买家获取手机号。"],
            ["POST /pickup/orders/:id/code", "买家获取验证码。"],
            ["POST /sms/webhook", "短信接收工具推送验证码。"],
            ["POST /admin/login", "后台登录。"],
            ["GET /admin/phones", "后台手机号列表。"],
            ["POST /admin/phones", "后台新增手机号。"],
            ["POST /admin/phones/:id/status", "后台调整手机号状态。"],
            ["GET /admin/orders", "后台订单列表。"],
            ["POST /admin/orders/:id/action", "后台人工处理订单。"],
            ["POST /admin/maintenance/run", "后台手动触发维护任务。"],
        ],
    )

    add_heading(doc, "五、验证情况")
    add_bullets(
        doc,
        [
            "多次执行 corepack pnpm verify 均通过。",
            "接口实测覆盖：创建订单、获取手机号、短信 webhook、获取验证码、超时重试、3 次转人工。",
            "接口实测覆盖：后台订单重试、关闭、拉黑。",
            "接口实测覆盖：订单到期自动过期、手机号冷却、冷却后恢复可用。",
            "接口实测覆盖：后台未登录 401、登录后携带 token 可访问。",
            "测试数据均已清理。",
        ],
    )

    add_heading(doc, "六、未完成或后续增强")
    add_bullets(
        doc,
        [
            "真实闲鱼订单同步和付款校验尚未接入。",
            "闲鱼消息自动回复尚未接入。",
            "真实短信转发 App、短信猫或 SIM 卡池尚未接入，当前已预留 webhook。",
            "Excel 批量导入手机号尚未实现。",
            "IP/设备频控尚未实现。",
            "更完整的订单黑名单和风控策略尚未实现。",
            "多管理员账号和权限分级尚未实现。",
            "正式生产部署尚未执行。",
        ],
    )

    add_heading(doc, "七、阶段结论")
    add_para(
        doc,
        "第2阶段核心目标已完成，并已超过最初“手机号资源池 + 状态 + 冷却 + 日志”的范围，实际形成了买家领取、验证码中转、后台处理和自动维护的 MVP 闭环。后续建议进入第3阶段：真实通道接入与上线验收。",
    )
    save_doc(doc, "第2阶段复盘文档（MVP核心业务闭环）.docx")


def main():
    now = datetime.now().strftime("%Y-%m-%d %H:%M")
    build_stage_1(now)
    build_stage_2(now)


if __name__ == "__main__":
    main()
