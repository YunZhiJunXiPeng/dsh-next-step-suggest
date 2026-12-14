# dsh-next-step

DSH 插件：把每轮回答末尾的「下一步」建议自动整理到输入框中，回车即发送，不合适可忽略（Esc）；默认用大模型判断候选是否为可执行的下一步行动（「还有问题告诉我」这类客套话会被静默丢弃）；关键字没匹配到时，点击工具栏图标可让大模型从最后一段提炼下一步建议；可选开启「润色」，可用宿主当前模型或自定义模型（Base URL + API Key + 模型名）把建议改写成可直接发送的指令（会消耗 token）。

## 安装

在 DSH 桌面版：**插件 → 添加插件 → 选择本地目录**，指向本目录。

或从 GitHub 安装：

```bash
dsh plugin --profile <你的 profile> add github:YunZhiJunXiPeng/dsh-next-step-suggest
```

安装后重启 DSH 生效。

## 开发

```powershell
node --test        # 运行纯函数单测（95 个用例）
node build.mjs     # 由 src/ 重新生成 client.js
```

修改功能时请编辑 `src/core.mjs` 或 `src/client.mjs`，然后重新构建。

## 配置

偏好键：`localStorage['dsh.next-step-suggest']`，字段说明见 `docs/DETAIL.md`。
