# 钱有数

**[打开在线演示](https://grit888.github.io/qianyoushu-demo/)** · [查账](https://grit888.github.io/qianyoushu-demo/#workspace/ledger) · [导入账单](https://grit888.github.io/qianyoushu-demo/#workspace/data/import) · [月结核对](https://grit888.github.io/qianyoushu-demo/#workspace/monthly-close)

钱有数是一个在浏览器中运行的个人收支工作台。打开即可使用合成样例。账单保存在当前浏览器，公开站不提供云端登录或跨设备同步。转账、取消会员与组合任务均为模拟操作。

## 三分钟试用

1. 进入[账单与对话](https://grit888.github.io/qianyoushu-demo/#workspace/ledger)，输入“查10月收入”，接着问“10月花了多少”“哪一笔消费最高”。点击“查看查询依据”检查范围和记录编号。
2. 打开[分类预算](https://grit888.github.io/qianyoushu-demo/#workspace/budget)，在演示账本的 2026 年 10 月把餐饮额度设为 20 元。餐饮消费 22 元，预算和月结应同时显示超支 2 元。
3. 在[月结核对](https://grit888.github.io/qianyoushu-demo/#workspace/monthly-close)选择同一账本和月份，填写期初 1000 元、实际期末 3930 元。页面会算出理论期末 3925 元，实际比理论多 5 元。保存后可切换月份再回来查看。

## 整理自己的账单

- 在[数据管理](https://grit888.github.io/qianyoushu-demo/#workspace/data/import)选择 CSV、微信支付导出的 XLSX 或支付宝对账 CSV。文件由浏览器本地解析。没有微信或支付宝的账户直连接口。
- 导入前请核对列映射、来源名称、交易状态和疑似重复项。相同来源和交易编号用于防重。缺少编号时，重叠文件中的相似流水需要人工复核。可先试用[合成 CSV 示例](https://grit888.github.io/qianyoushu-demo/sample-ledger.csv)。
- 账单明细、消费复盘、预算、情景估算和月结可以切换演示账本、全部导入账单或单个来源。内置 CSV 示例归入演示范围。月度分类额度跨范围共用，实际金额按当前范围计算。
- [异常候选](https://grit888.github.io/qianyoushu-demo/#workspace/anomalies)对导入记录检查同一来源、同一商户 5 分钟内的同额付款，以及连续三个月每月一笔、扣款日相近且第三个月涨价的情况。可查看原单、标为正常或留待核查。候选不代表重复扣费或欺诈。
- 周期计划需手动关联已发生的支出。未关联的计划不会写入账单。批量分类只修改预览确认的记录。

### 消费与余额

净消费按原消费月份扣除已确认的退款和代付回款。月结余额按实际进出月份核对，转账单列。

```text
理论期末余额 = 期初余额 + 收入 − 原始消费 + 当月到账退款 + 转入 − 转出
余额差额 = 实际期末余额 − 理论期末余额
```

代付回款已计入转入，余额不会再加一次。微信部分退款按原单状态拆分，到账月份依据退款金额和笔数分组核对，不能据此证明具体订单关联。旧版仅保留净额的记录无法还原原价。请核对未确认流水、全额退款排除项、跨来源重复记录和账单覆盖日期。

## 可选的模型解读

查账和金额计算使用本机规则。**无需密钥也可以生成规则摘要**。网站不提供共享密钥。

1. 打开[模型配置](https://grit888.github.io/qianyoushu-demo/#workspace/model-settings)，填写自己的 OpenAI 兼容服务地址、模型名和 API Key，或使用 [MiniMax 中国区预设](https://platform.minimax.cn/docs/api-reference/text-openai-api)。测试连接只发固定短消息。
2. 配置默认保留在本标签页。主动勾选长期保存后，密钥会以明文留在此浏览器，请勿在共用电脑上勾选。旧版已保存的配置可在同一页面清除。
3. 到月结页查看汇总预览，点击“生成本月解读”才会向所选服务发送月度汇总。金额单位为人民币分。请求不含逐笔流水、商户、交易编号、真实来源名或期初期末余额。服务商可能计费，需支持浏览器跨域访问。请求失败会注明原因并回退到本机摘要。

## 备份与清理

在[备份与恢复](https://grit888.github.io/qianyoushu-demo/#workspace/data/backup)导出 JSON。支持读取版本 1 至 8。备份包含账单明细及来源，请妥善保管。模型配置和密钥不会写入备份。恢复会整体替换本机账本，先预览再确认。

“重置演示”保留已导入账单、预算、计划和月结。彻底删除本机账本需在备份页单独确认，模型配置需在模型页单独清除。清理浏览器站点数据也会丢失本机记录。

## 在自己电脑上运行

本仓库根目录就是公开静态站。下载并解压仓库，在包含 `index.html` 的目录执行以下命令。需要 Python 3。

```shell
python -m http.server 3088 --bind 127.0.0.1
```

打开 [http://127.0.0.1:3088/](http://127.0.0.1:3088/)。本机地址和线上地址的浏览器存储分别独立。
