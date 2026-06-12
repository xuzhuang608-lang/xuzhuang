# SmsForwarder 短信接入配置记录

更新时间：2026-06-10

## 当前结论

本地联调已通过：

```text
安卓手机收到短信
-> SmsForwarder 触发短信转发规则
-> Webhook 发送到后端 /sms/webhook
-> 后端提取验证码
-> 匹配等待验证码的订单
-> 买家页点击获取验证码后展示
```

## 当前电脑地址

电脑局域网 IP：

```text
192.168.31.165
```

Webhook 地址：

```text
http://192.168.31.165:3001/sms/webhook?phone=手机号&secret=replace-me
```

说明：

- `phone=手机号` 替换为实际接收验证码的 SIM 卡手机号。
- `secret=replace-me` 必须和项目 `.env` 里的 `SMS_WEBHOOK_SECRET` 一致。
- 如果电脑 Wi-Fi 或网络变化，`192.168.31.165` 可能会变，需要重新查看电脑局域网 IP。

## SmsForwarder 发送通道

发送通道类型：

```text
Webhook
```

通道名称：

```text
公考雷达
```

请求方式：

```text
POST
```

Webhook Server：

```text
http://192.168.31.165:3001/sms/webhook?phone=手机号&secret=replace-me
```

消息模板：

```text
msg=[msg]&source=SmsForwarder
```

Secret：

```text
留空
```

成功应答关键词：

```text
留空
```

说明：成功应答关键词留空时，SmsForwarder 以 HTTP 200 作为成功标准。后端已把短信 webhook 成功响应统一为 200。

## SmsForwarder 短信转发规则

规则类型：

```text
短信转发规则
```

规则别名建议：

```text
公考雷达验证码
```

发送通道：

```text
公考雷达
```

匹配卡槽：

```text
不限卡槽
```

匹配字段：

```text
全部
```

关键词：

```text
验证码
```

启用自定义模板：

```text
关闭
```

启用正则替换内容：

```text
关闭
```

启用该条转发规则：

```text
开启
```

免打扰时间段：

```text
00:00 ~ 00:00
```

## 手机系统权限

SmsForwarder 必须允许：

```text
短信权限
通知权限
电话/读取手机状态权限
后台运行
自启动
电池优化不限制
```

如果真实短信没有转发日志，优先检查这些权限。

## 后端调试日志

为了排查短信转发问题，当前后端会写入调试日志：

```text
data/sms-webhook-debug.jsonl
```

日志会记录：

```text
接收到的字段
来源
短信内容预览
提取到的验证码掩码
匹配结果
```

正式上线前建议关闭或定期清理该调试日志，避免长期保存短信内容。

当前 `.env` 已按上线模式关闭：

```text
SMS_WEBHOOK_DEBUG_LOG=false
```

正式上线建议：

```text
SMS_WEBHOOK_DEBUG_LOG=false
```

## 联调临时配置

此前本地排查曾使用较宽松配置：

```text
CODE_WAIT_TIMEOUT_MINUTES=15
GET_CODE_RATE_LIMIT_MAX=300
SMS_WEBHOOK_DEBUG_LOG=true
```

当前已按上线建议改回：

```text
CODE_WAIT_TIMEOUT_MINUTES=5
GET_CODE_RATE_LIMIT_MAX=40
SMS_WEBHOOK_DEBUG_LOG=false
```

## 常见问题判断

### Webhook 测试成功，但真实短信不转发

通常是短信转发规则没有触发，或安卓系统没有把短信事件交给 SmsForwarder。

处理：

```text
检查转发规则是否启用
检查发送通道是否选择为公考雷达
检查匹配字段是否为全部
检查关键词是否为验证码
检查系统短信权限和后台保活权限
```

### 后端收到 NO_CODE

说明 SmsForwarder 已经请求后端，但请求内容里没有可识别的 4-8 位验证码。

处理：

```text
查看 data/sms-webhook-debug.jsonl 的 contentPreview
确认消息模板仍为 msg=[msg]&source=SmsForwarder
确认真实短信内容包含验证码数字
```

### 买家页提示暂无验证码

说明订单仍在等待验证码，但后端还没有匹配到验证码。

处理：

```text
查看后台操作日志
查看 data/sms-webhook-debug.jsonl
确认 SmsForwarder 转发日志是否成功
必要时使用后台“手动补验证码”兜底
```

## 当前兜底方案

后台已支持手动补验证码：

```text
后台 -> 手动补验证码 -> 输入订单号和验证码 -> 买家页点击获取验证码
```

用于 SmsForwarder 暂时不稳定时的人工兜底。
