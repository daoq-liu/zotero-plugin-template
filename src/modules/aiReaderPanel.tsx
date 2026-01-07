import React, { useMemo, useState } from "react";
import { createRoot, Root } from "react-dom/client";
import { getLocaleID } from "../utils/locale";

const roots = new WeakMap<HTMLDivElement, Root>();

const containerStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 12,
  padding: "12px 10px",
  fontSize: 13,
};

const sectionStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 8,
  padding: 10,
  borderRadius: 8,
  background: "rgba(0, 0, 0, 0.04)",
};

const labelStyle: React.CSSProperties = {
  fontWeight: 600,
  marginBottom: 2,
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  border: "1px solid rgba(0, 0, 0, 0.2)",
  borderRadius: 6,
  padding: "6px 8px",
  fontSize: 12,
  background: "white",
};

const helpTextStyle: React.CSSProperties = {
  color: "rgba(0, 0, 0, 0.65)",
  fontSize: 11,
};

const buttonRowStyle: React.CSSProperties = {
  display: "flex",
  gap: 8,
  justifyContent: "flex-end",
};

const buttonStyle: React.CSSProperties = {
  border: "1px solid rgba(0, 0, 0, 0.2)",
  borderRadius: 6,
  padding: "6px 10px",
  background: "white",
  cursor: "pointer",
  fontSize: 12,
};

function AiReaderPanel() {
  const [endpoint, setEndpoint] = useState("https://api.openai.com/v1");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("gpt-4o-mini");

  const preview = useMemo(() => {
    if (!endpoint || !model) {
      return "请填写 API 地址与模型名称";
    }
    return `POST ${endpoint.replace(/\/+$/, "")}/chat/completions`;
  }, [endpoint, model]);

  return (
    <div style={containerStyle}>
      <section style={sectionStyle}>
        <div style={labelStyle}>OpenAI 兼容 API 设置</div>
        <label>
          API 地址
          <input
            style={inputStyle}
            type="text"
            placeholder="https://api.openai.com/v1"
            value={endpoint}
            onChange={(event) => setEndpoint(event.target.value)}
          />
        </label>
        <label>
          API Key
          <input
            style={inputStyle}
            type="password"
            placeholder="sk-..."
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
          />
        </label>
        <label>
          模型
          <input
            style={inputStyle}
            type="text"
            placeholder="gpt-4o-mini"
            value={model}
            onChange={(event) => setModel(event.target.value)}
          />
        </label>
        <div style={helpTextStyle}>预览：{preview}</div>
        <div style={buttonRowStyle}>
          <button style={buttonStyle} type="button">
            测试连接
          </button>
          <button style={buttonStyle} type="button">
            保存配置
          </button>
        </div>
        <div style={helpTextStyle}>
          当前仅为 UI 原型，后续会加入保存与调用模型逻辑。
        </div>
      </section>
      <section style={sectionStyle}>
        <div style={labelStyle}>阅读助手</div>
        <div style={helpTextStyle}>
          这里将显示摘要、选中文本或截图后的 AI 反馈区域。
        </div>
        <div
          style={{
            border: "1px dashed rgba(0, 0, 0, 0.2)",
            borderRadius: 8,
            padding: 10,
            minHeight: 80,
            background: "rgba(255, 255, 255, 0.6)",
          }}
        >
          准备就绪，等待输入。
        </div>
      </section>
    </div>
  );
}

export function registerAiReaderPanel() {
  Zotero.ItemPaneManager.registerSection({
    paneID: "ai-assistant",
    pluginID: addon.data.config.addonID,
    header: {
      l10nID: getLocaleID("item-section-ai-assistant-head-text"),
      icon: "chrome://zotero/skin/16/universal/book.svg",
    },
    sidenav: {
      l10nID: getLocaleID("item-section-ai-assistant-sidenav-tooltip"),
      icon: "chrome://zotero/skin/20/universal/search.svg",
    },
    bodyXHTML:
      '<html:div id="ai-assistant-root" style="width: 100%;"></html:div>',
    onRender: ({ body, setEnabled, tabType }) => {
      setEnabled(tabType === "reader");
      const container = body.querySelector(
        "#ai-assistant-root",
      ) as HTMLDivElement | null;
      if (!container) {
        return;
      }
      let root = roots.get(container);
      if (!root) {
        root = createRoot(container);
        roots.set(container, root);
      }
      root.render(<AiReaderPanel />);
    },
    onDestroy: ({ body }) => {
      const container = body.querySelector(
        "#ai-assistant-root",
      ) as HTMLDivElement | null;
      if (!container) {
        return;
      }
      const root = roots.get(container);
      if (root) {
        root.unmount();
        roots.delete(container);
      }
    },
  });
}
