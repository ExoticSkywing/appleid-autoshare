(function (global) {
  "use strict";

  var SHADOWROCKET_RULES = [
    "DOMAIN-SUFFIX,gs-loc.apple.com,REJECT",
    "DOMAIN-SUFFIX,gs-loc-cn.apple.com,REJECT",
    "DOMAIN-KEYWORD,gs-loc,REJECT",
  ];

  var DATA = {
    version: "2.0.0",
    title: "iOS虚拟定位",
    defaultLayout: "landscape",
    layouts: [
      { id: "landscape", label: "横版图解" },
      { id: "portrait", label: "竖版图解" },
    ],

    guideTip: {
      emoji: "📖",
      tone: "blue",
      title: "看图小提示（花 3 秒扫一眼，照着点就行）",
      items: [
        {
          plainText:
            "从哪开始看：每张大图都从左上角第 1 步开始，顺着数字 1 → 2 → 3 → 4 → 5 → 6 和箭头往下走就行；要是同一张手机图里标了 ①、②、③，就先弄 ①、再弄 ②、最后弄 ③。",
          segments: [
            { text: "从哪开始看", bold: true },
            { text: "：每张大图都从" },
            { text: "左上角第 1 步", bold: true },
            { text: "开始，顺着数字 " },
            { text: "1 → 2 → 3 → 4 → 5 → 6", bold: true },
            { text: " 和箭头往下走就行；要是同一张手机图里标了 " },
            { text: "①、②、③", bold: true },
            { text: "，就先弄 ①、再弄 ②、最后弄 ③。" },
          ],
        },
        {
          plainText:
            "🔵 蓝色的框：框哪就点哪 —— 框住按钮就直接点，框住输入框就往里粘贴。",
          segments: [
            { text: "🔵 " },
            { text: "蓝色的框", bold: true },
            { text: "：" },
            { text: "框哪就点哪", bold: true },
            { text: " —— 框住按钮就直接点，框住输入框就往里粘贴。" },
          ],
        },
        {
          plainText:
            "🟡 黄色的框：重点留神一下 —— 比如复制飞书里的代码、长按配置文件、点黄色刷新键（第一张图带 ★ 号的是买卡密的地方）。",
          segments: [
            { text: "🟡 " },
            { text: "黄色的框", bold: true },
            { text: "：" },
            { text: "重点留神一下", bold: true },
            {
              text: " —— 比如复制飞书里的代码、长按配置文件、点黄色刷新键（第一张图带 ★ 号的是买卡密的地方）。",
            },
          ],
        },
        {
          plainText:
            "🟢 绿色的框：看一眼就行，不用乱点 —— 比如把字符复制存好、看看证书是不是写着「正常」、最后看微信和地图定位成功的效果（粉框是不想定位时才点的恢复键）。",
          segments: [
            { text: "🟢 " },
            { text: "绿色的框", bold: true },
            { text: "：" },
            { text: "看一眼就行，不用乱点", bold: true },
            {
              text: " —— 比如把字符复制存好、看看证书是不是写着「正常」、最后看微信和地图定位成功的效果（粉框是不想定位时才点的恢复键）。",
            },
          ],
        },
      ],
    },

    chapters: [
      {
        id: "ch1",
        index: 1,
        title: "一、获取 UDID 与安装宇宙签（三步一图通）",
        portraitTitle: "一、获取 UDID 与安装宇宙签（手机原图竖版）",
        callout: null,
        codeBlock: null,
        images: {
          landscape: {
            src: "/static/assets/ireloc/ch1-landscape.webp",
            width: 2460,
            height: 3180,
            alt: "一、获取 UDID 与安装宇宙签（横版侧栏详解图解）",
          },
          portrait: {
            src: "/static/assets/ireloc/ch1-portrait.webp",
            width: 1844,
            height: 4000,
            alt: "一、获取 UDID 与安装宇宙签（手机原图竖版图解）",
          },
        },
      },
      {
        id: "ch2",
        index: 2,
        title: "二、添加软件源并签名安装 iReloc（六步一图通）",
        portraitTitle: "二、添加软件源并签名安装 iReloc（2×3 竖版一图通）",
        callout: {
          emoji: "📌",
          tone: "yellow",
          text: "软件源地址（点击下方代码框右上角即可一键复制，用于图解 STEP 04 粘贴）：",
          segments: [
            {
              text: "软件源地址（点击下方代码框右上角即可一键复制，用于图解 STEP 04 粘贴）：",
              bold: true,
            },
          ],
        },
        codeBlock: {
          id: "appstore-url",
          lang: "Plain Text",
          copyLabel: "复制",
          copiedLabel: "✓ 已复制",
          content: "https://appstore.1yo.cc/appstore",
          lines: ["https://appstore.1yo.cc/appstore"],
        },
        images: {
          landscape: {
            src: "/static/assets/ireloc/ch2-landscape.webp",
            width: 2560,
            height: 2987,
            alt: "二、添加软件源并签名安装 iReloc（六合一横版图解）",
          },
          portrait: {
            src: "/static/assets/ireloc/ch2-portrait.webp",
            width: 2220,
            height: 6606,
            alt: "二、添加软件源并签名安装 iReloc（六合一竖版图解）",
          },
        },
      },
      {
        id: "ch3",
        index: 3,
        title: "三、签名安装 iReloc 与防回弹代理规则设置（六步一图通）",
        portraitTitle: "三、签名安装 iReloc 与防回弹代理规则设置（2×3 竖版一图通）",
        callout: {
          emoji: "💡",
          tone: "blue",
          text: "提示：完成位置权限授权后，点击 iReloc 主界面右上角「⚙️ 齿轮」图标即可进入 STEP 06 设置页，开启「远距离防回弹代理规则」。",
          segments: [
            {
              text: "提示：完成位置权限授权后，点击 iReloc 主界面右上角「⚙️ 齿轮」图标即可进入 STEP 06 设置页，开启「远距离防回弹代理规则」。",
              bold: true,
            },
          ],
        },
        codeBlock: null,
        images: {
          landscape: {
            src: "/static/assets/ireloc/ch3-landscape.webp",
            width: 2560,
            height: 2987,
            alt: "三、签名安装 iReloc 与防回弹代理规则设置（六合一横版图解）",
          },
          portrait: {
            src: "/static/assets/ireloc/ch3-portrait.webp",
            width: 2220,
            height: 6606,
            alt: "三、签名安装 iReloc 与防回弹代理规则设置（六合一竖版图解）",
          },
        },
      },
      {
        id: "ch4",
        index: 4,
        title: "四、小火箭防回弹规则配置与开始定位（六步一图通）",
        portraitTitle: "四、小火箭防回弹规则配置与开始定位（2×3 竖版一图通）",
        callout: {
          emoji: "🚀",
          tone: "yellow",
          text: "小火箭（Shadowrocket）纯文本粘贴专用 3 行规则（已删去多余头部，点击下方代码框右上角「复制」后，直接粘贴到配置文件 [Rule] 这一行的正下方即可）： 图 1 中的复制操作换成这个",
          highlightText: "图 1 中的复制操作换成这个",
          segments: [
            {
              text: "小火箭（Shadowrocket）纯文本粘贴专用 3 行规则（已删去多余头部，点击下方代码框右上角「复制」后，直接粘贴到配置文件 [Rule] 这一行的正下方即可）：",
              bold: true,
            },
            { text: " " },
            {
              text: "图 1 中的复制操作换成这个",
              bold: true,
              highlight: "red",
            },
          ],
        },
        codeBlock: {
          id: "shadowrocket-rules",
          lang: "Plain Text",
          copyLabel: "复制",
          copiedLabel: "✓ 已复制",
          content: SHADOWROCKET_RULES.join("\n"),
          lines: SHADOWROCKET_RULES.slice(),
        },
        images: {
          landscape: {
            src: "/static/assets/ireloc/ch4-landscape.webp",
            width: 2560,
            height: 2987,
            alt: "四、小火箭防回弹规则配置与开始定位（六合一横版图解）",
          },
          portrait: {
            src: "/static/assets/ireloc/ch4-portrait.webp",
            width: 2220,
            height: 6606,
            alt: "四、小火箭防回弹规则配置与开始定位（六合一竖版图解）",
          },
        },
      },
    ],
  };

  global.IRELOC_GUIDE_DATA = DATA;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = DATA;
  }
})(typeof window !== "undefined" ? window : globalThis);
