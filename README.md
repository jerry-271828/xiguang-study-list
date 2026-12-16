# 隙光 · 学习清单

为 2026 年 7 月 13 日至 8 月 29 日设计的移动端学习清单。数据仅保存在当前浏览器的 `localStorage` 中。

## 本地运行

```bash
npm install
npm run dev
```

生产构建：`npm run build`。

## 移动端回归测试

测试覆盖任务状态局部更新、未完成卡片尺寸、连续触控翻页、周总结返回与转盘指针：

```bash
npm run test:mobile
```

普通桌面系统首次运行前需要执行 `npx playwright install chromium`。HarmonyOS PC 会自动复用 `~/.playwright-ohos` 中已签名的 Chromium。

## 翻页字体

页面和翻页快照共用 `src/fonts/` 下的 WOFF2 字体子集，源自 Google Fonts 的 [Noto Serif SC](https://github.com/google/fonts/tree/main/ofl/notoserifsc) 和 [Urbanist](https://github.com/google/fonts/tree/main/ofl/urbanist)。两者均采用 SIL Open Font License 1.1，许可文件随站点发布在 `public/licenses/`。

子集使用 FontTools 按 `src/main.js` 的内置文案和可打印 ASCII 字符生成，保留 400–600 字重。新增文案若包含子集外的字，可重新生成子集。未收录的字在页面和快照中均使用系统后备字体。
